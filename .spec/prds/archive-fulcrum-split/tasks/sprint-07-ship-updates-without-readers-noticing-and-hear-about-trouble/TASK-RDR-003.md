# RDR-003 — A holocron-web update reaches readers only after its candidate serves the canary page

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Sequence: 6 · Wave: B
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** A holocron-web deploy reaches every reader at once with no check, and a naive check would pass a broken build: the document render re-enters the Worker through `env.SELF` without a version pin and the public cache key is shared with production, so the 100% version answers for the candidate.

**Why it matters.** holocron-web is part of the archive product (02-system-components.md line 16), and at this point in the roadmap it is the only deploy that can break the circulating links. Fusion F2 makes this task the sprint's proof that readers are protected from a bad deploy. Gate steps 22, 23, 24, 32 and 41 run it.

**Current.** packages/web/package.json line 13: `vinext build && wrangler deploy`. `wrangler deployments status` showed one version, `(100%) ada602b1-34c3-4a6f-b111-5e783f90762a`, on 2026-11-04. wrangler.jsonc has `workers_dev: false` and no `preview_urls` or `version_metadata`; proxy.ts keys the cache at line 205 and renders through `env.SELF` at line 354 with fresh headers.

**Desired.** `pnpm -C packages/web run deploy` uploads a version that takes no readers, judges it on the live hostname by its own render of the canary page, and moves readers to it only when the page answers 200 with the marker.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: pin the `env.SELF` render in proxy.ts to the serving version with `Cloudflare-Workers-Version-Overrides: holocron-web="<id>"` built from a `version_metadata` binding, never from a request header and put that version id in the `caches.default` key, so a candidate can neither read nor fill the pages production has cached.
- MUST: judge a candidate by the canary marker, not by status alone, using `readCanary` from `packages/web/scripts/lib/canary.mjs`.
- MUST: leave the deployment as it was after a refusal (`<previous>@100` only), and print `rollback: pnpm -C packages/web exec wrangler rollback <previous id>` after a promotion.
- MUST: keep today's cache key and send no override header in proxy.ts when the `CF_VERSION_METADATA` binding is absent (a bindings-less dev stack), so the existing local public-cache suites behave as they do today.
- MUST: stamp `x-holocron-version: <CF_VERSION_METADATA.id>` on every `/d/` response proxy.ts returns (HIT, MISS and error), and judge a candidate only on a response whose `x-holocron-version` equals the candidate id, retrying for up to 120 seconds after the 0% entry is created. A candidate that never answers as itself is refused with `refused <id>: candidate never answered as itself`. WHY: a 0% entry takes seconds to reach every data centre, and a probe answered by the previous version would promote a broken build.
- MUST: print exactly the lines the gate steps read: `refused <candidate id>: canary answered <status>, expected 200 with holocron-canary-serving; readers stay on <previous id>` (or `canary answered 200 without holocron-canary-serving`) with exit 1, and `promoted <candidate id>: canary answered 200 with holocron-canary-serving` then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>` with exit 0.
- MUST: change `packages/web/package.json` `deploy` to `node scripts/promote-web-version.mjs`, which runs `vinext build`, then `wrangler versions upload` with any extra arguments passed through.
- MUST: fail closed before any upload when `CANARY_TOKEN` is unset, naming RDR-001's `## Handoff` as where its value lives.
- NEVER: give a candidate reader traffic before its probe passes: upload with `wrangler versions upload`, add it with `wrangler versions deploy <previous>@100 <candidate>@0`, and probe only with the `Cloudflare-Workers-Version-Overrides` header. If Cloudflare refuses a 0% entry, STOP and report the task blocked; NEVER fall back to 1% or more.
- NEVER: enable `workers_dev` or `preview_urls` on holocron-web: EDGE-007 turned workers.dev off on purpose (wrangler.jsonc lines 18-32), and a version URL would publish the reader on a second host.
- NEVER: change `deploy:preview`: the web-client PRD's landed Sprint 07 tests (`packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`, `fix-edge-006-1-self-fetch.test.mjs`) spawn it.
- NEVER: print a key, a Cloudflare token or a secret value, including in wrangler output copied to logs.
- NEVER: name or open any scenario file other than the five visible UC-ARCH-05 flow and journey files.
- STRICTLY: the test drives the real scripts as subprocesses and reads the real deployment with `wrangler deployments status` and `wrangler versions list`; it never stubs wrangler or the reader.
- STRICTLY: a refused candidate is taken out of the deployment with `wrangler versions deploy <previous>@100 -y` before the script exits.

## SPECIFICATION

**Objective:** `pnpm -C packages/web run deploy` builds holocron-web, uploads the build as a version that takes no reader traffic, checks the canary page on docs.holocrnlib.com as that version renders it, and moves readers to it only when the page answers 200 with `holocron-canary-serving`; otherwise readers stay on the previous version.

**Success state:** A build uploaded with `--var ORIGIN_BASE_URL:https://origin-docs.invalid` is refused with `refused <id>: canary answered 502 …` and the deployment still lists only the previous version at 100%; an unchanged build is promoted with `promoted <id>: canary answered 200 with holocron-canary-serving`; a poll of the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` records 0 failed opens across both.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_canary** (cli): One document titled `Holocron health canary` in the production archive. Before the Sprint 08 switch that archive is the device platform, reached at `https://holocron.tail011a51.ts.net:44111/mcp` with the bearer `HOLO_KEY_MCP`. It was stored and shared once by `node packages/web/scripts/canary-page.mjs create` through the real `store_document` and `share_document` tools. Its body holds the line `holocron-canary-serving`, and `https://docs.holocrnlib.com/d/<CANARY_TOKEN>` answers 200 with that line. `CANARY_DOCUMENT_ID` and `CANARY_TOKEN` hold the two values `create` printed.
  - 1 shared document titled `Holocron health canary` with `is_public` true and a share token of the form `mcp-<uuid>`
  - `GET https://docs.holocrnlib.com/d/<CANARY_TOKEN>` answers 200 and its body contains `holocron-canary-serving`
- **live_web_deployment** (cli): The production `holocron-web` Worker on `docs.holocrnlib.com`, deployed by `wrangler deploy`. On 2026-11-04 `pnpm -C packages/web exec wrangler deployments status` listed exactly one version, `(100%) ada602b1-34c3-4a6f-b111-5e783f90762a`, created 2026-09-26. Each case records the version at 100% when it starts; that is `<previous id>`.
  - `wrangler deployments status` lists exactly 1 version at 100%
  - `packages/web/wrangler.jsonc` has `workers_dev: false`, no `preview_urls`, and the custom domain `docs.holocrnlib.com`
- **live_presplit_link** (recorded_external): The operator's circulating pre-split share link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, observed on 2026-11-04 at HEAD 8d5ae5f56 answering HTTP 200 with `<h1 class="reading-title">The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`. Its body does not contain `holocron-canary-serving`. It is read only; nothing writes to it.
  - `GET https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 200 with the heading text `The Factory as One Harness Runtime`
  - the same body has 0 occurrences of `holocron-canary-serving`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A broken website candidate is judged on its own render and refused, and readers never see it [PRIMARY]

**GIVEN** production `holocron-web` serving `docs.holocrnlib.com` with one version at 100%, the canary page healthy, and the circulating link polled every 5 seconds  
**WHEN** the operator runs `node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid`  
**THEN** the candidate is uploaded, added at 0%, probed with its version override and refused: stdout ends `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`, exit 1; `wrangler deployments status` lists only `(100%) <previous id>`; the refused id is in `wrangler versions list`; the poll has 0 lines not ending ` 200`

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts` |
| Test function | `RDR-003-AC1` |
| Tier | `integration` |
| Verification service | the real production `holocron-web` Worker on Cloudflare: `wrangler versions upload`, `wrangler versions deploy`, `wrangler deployments status`, and the live canary page on `docs.holocrnlib.com` requested with `Cloudflare-Workers-Version-Overrides` |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1` |
| Positive example | The same command after RDR-003 lands: the broken candidate is uploaded, judged and refused; stdout ends `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`; exit 1; `wrangler deployments status` lists only `(100%) <previous id>` and not the refused id; the poll of the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` has 0 lines not ending ` 200`. |
| RED input | On base `promote-web-version.mjs` does not exist and `pnpm -C packages/web run deploy` runs `vinext build && wrangler deploy`, which puts a broken build in front of every reader at once. The seam the fix closes: with base proxy.ts, a candidate uploaded with `--var ORIGIN_BASE_URL:https://origin-docs.invalid`, added at 0% and requested on docs.holocrnlib.com with `Cloudflare-Workers-Version-Overrides: holocron-web="<candidate id>"`, answers 200 with `holocron-canary-serving`, because the cache key (proxy.ts line 205) is shared with production and the render subrequest on `env.SELF` (line 354) lands on the 100% version. Capture that response as the RED log before changing proxy.ts. |

SCENARIO_SUMMARY: A broken website candidate is judged on its own render and refused, and readers never see it — 2 case(s) on the real service; the first starts from `live_web_deployment`.

### AC-2 — A good website candidate passes the same check and becomes the only version serving

**GIVEN** the same production deployment, the canary healthy and the circulating link polled  
**WHEN** the operator runs `node packages/web/scripts/promote-web-version.mjs` with no extra arguments, then requests the canary three times, 3 seconds apart  
**THEN** stdout ends `promoted <candidate id>: canary answered 200 with holocron-canary-serving`, then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`, exit 0; `wrangler deployments status` lists only `(100%) <candidate id>`; the third request answers `HTTP/2 200` with `x-holocron-cache: HIT`; the poll has 0 lines not ending ` 200`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts` |
| Test function | `RDR-003-AC2` |
| Tier | `integration` |
| Verification service | the real production `holocron-web` Worker on Cloudflare and the live canary page on `docs.holocrnlib.com` |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2` |
| Positive example | The same command after RDR-003 lands: stdout ends `promoted <candidate id>: canary answered 200 with holocron-canary-serving` then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`; exit 0; `wrangler deployments status` lists only `(100%) <candidate id>`; the third canary request answers `HTTP/2 200` with `x-holocron-cache: HIT`; the poll of the circulating link has 0 lines not ending ` 200`. |
| RED input | On base the script does not exist, so `node packages/web/scripts/promote-web-version.mjs` exits 1 with `Cannot find module`. A runner that refuses every candidate fails this case, and so does a cache key that stopped caching (the third request reads `x-holocron-cache: MISS`). |

SCENARIO_SUMMARY: A good website candidate passes the same check and becomes the only version serving — 1 case(s) on the real service; the first starts from `live_web_deployment`.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `promote-web-version.mjs` exits 1 and prints `refused` when the candidate's canary page answers 502. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1` |
| TC-2 | `wrangler deployments status` lists only the previous version at 100% after a refused candidate. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1` |
| TC-3 | The poll log of the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` has 0 lines not ending ` 200` across a refused candidate. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1` |
| TC-4 | `wrangler deployments status` lists only the candidate at 100% after `promote-web-version.mjs` exits 0. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2` |
| TC-5 | The third canary request after promotion carries `x-holocron-cache: HIT`. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2` |
| TC-6 | The poll log of the circulating link has 0 lines not ending ` 200` across a promotion. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/04-uc-arch.md :74-83 — UC-ARCH-05 and its four acceptance criteria
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :55-58 — T-ARCH-019..022 pass/fail wording
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :97-102 — probe every minute, alert after two failures, five-minute receipt bound
- .spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md :12-17 — holocron-web is part of the archive product
- .spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md :84-91 — stance 9: versioned deploys, one-command rollback, promotion gate
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :93-106 — CAP-DEPL-01 hops: upload, probe the version, promote, roll back
- packages/web/proxy.ts :89-130 — the SELF binding and the canonical origin the fill and the cache key pin to
- packages/web/proxy.ts :150-208 — cache headers and cacheKeyRequest, which gains the version id
- packages/web/proxy.ts :318-360 — the fill render built with fresh headers and sent through env.SELF, which gains the version pin
- packages/web/worker/index.ts :15-75 — inner-render fidelity: an origin failure becomes 502 + no-store
- packages/web/app/(public)/d/[token]/error.tsx :1-30 — the outage shell the worker downgrades to 502
- packages/web/wrangler.jsonc :1-76 — workers_dev false, the custom domain, SELF, vars; the version_metadata binding is added here
- packages/web/package.json :5-15 — the deploy scripts the gated deploy replaces
- packages/web/README.md :38-44 — vinext build rewrites .next/types; run next typegen before committing
- packages/web/scripts/poll-circulating-token.sh :1-34 — the poller this test runs across each upload
- packages/web/scripts/verify-public-cache.mjs :1-60 — the existing public-cache verifier that must still pass after the cache key gains the version id

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/scripts/promote-web-version.mjs (NEW)
- packages/web/proxy.ts (MODIFY)
- packages/web/wrangler.jsonc (MODIFY)
- packages/web/package.json (MODIFY)
- packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/scripts/lib/** and packages/web/scripts/canary-page.mjs - RDR-001's; this task imports `readCanary` and `CANARY_MARKER`
- packages/web/scripts/poll-circulating-token.sh - RDR-002's; this task's test runs it
- packages/web/worker/** and packages/web/app/** - the render and its 502 downgrade stay as they are
- packages/web/e2e/** - the web-client PRD's landed lanes, read only
- packages/archive/src/**, packages/archive/wrangler.jsonc and packages/monitor/** - other records' Workers

**EXCLUSIVE RESOURCES:** `deploy:holocron-web`, `canary:docs.holocrnlib.com`

**SUPERSEDES:** none

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05 AC-2, T-ARCH-020, 01-architecture-posture.md stance 9, CAP-DEPL-01, 02-system-components.md holocron-web row (product: archive)
- **provide**: `node packages/web/scripts/promote-web-version.mjs [extra wrangler versions upload arguments]`: holocron-web's gated deploy; `pnpm -C packages/web run deploy` runs it
- **provide**: holocron-web's inner render pinned to the version that serves the request, and a public cache key per version
- **consume**: RDR-001's canary page and `packages/web/scripts/lib/canary.mjs`
- **consume**: Cloudflare version overrides (`Cloudflare-Workers-Version-Overrides`) on docs.holocrnlib.com, and a deployment entry at 0%
- **boundary_contract**: A holocron-web candidate has 0% of reader traffic until `GET https://docs.holocrnlib.com/d/$CANARY_TOKEN` with `Cloudflare-Workers-Version-Overrides: holocron-web="<candidate id>"` answers 200 with `holocron-canary-serving`; a refused candidate is removed from the deployment
- **boundary_contract**: proxy.ts: the env.SELF render carries `Cloudflare-Workers-Version-Overrides: holocron-web="<CF_VERSION_METADATA.id>"` taken from the binding, never from the client; the caches.default key is `${canonical}/__public-cache/<version id>${pathname}`
- **boundary_contract**: This record is the sprint's proof that readers are protected from a bad deploy (fusion F2): a circulating share link polled every few seconds shows 0 failed opens across a refused and a promoted website version

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md (stance 9)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DEPL-01)
- https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/
- https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/

**Interaction notes**

- VERSION URLS: Cloudflare serves Version URLs only on workers.dev, and they are off by default when `workers_dev` is false. EDGE-007 turned workers.dev off on purpose, so the candidate is probed on `docs.holocrnlib.com` with `Cloudflare-Workers-Version-Overrides`, which reaches a version in the deployment even at 0%.
- SELF: Cloudflare's version-overrides page says a service-binding subrequest carries the override only when the header is on it. proxy.ts builds the fill request with fresh headers (lines 333-347), so it must add `Cloudflare-Workers-Version-Overrides: holocron-web="<own id>"` itself, from the `version_metadata` binding.
- CACHE: with the version id in the key (`${canonical}/__public-cache/<version id>${pathname}`), a promoted version starts with a cold cache in each data centre and fills it on the first request; a refused candidate never reads or writes production's entries.
- BREAK: `--var ORIGIN_BASE_URL:https://origin-docs.invalid` gives the candidate an origin it cannot reach, so its own render throws, the error shell is downgraded to `502` + `no-store` (packages/web/worker/index.ts lines 55-66), and nothing is cached.
- LOCAL: when the binding is absent proxy.ts keeps today's key and sends no override, so the bindings-less dev stacks and packages/web/scripts/verify-public-cache.mjs behave as they do today.
- 0%: confirm at implementation that `wrangler versions deploy <previous>@100 <candidate>@0 -y` is accepted. If it is not, stop and report the task blocked; a share above 0% would send readers to an unjudged build.

**Pattern:**

```js
// packages/web/proxy.ts (sketch)
const version = (env as WorkerBindings).CF_VERSION_METADATA?.id ?? null;
// cache key
return new Request(version ? `${origin}/__public-cache/${version}${url.pathname}` : `${origin}/__public-cache${url.pathname}`, { method: "GET" });
// fill render
if (version) innerHeaders.set("cloudflare-workers-version-overrides", `holocron-web="${version}"`);
// every /d/ response this file returns
if (version) headers.set("x-holocron-version", version);

// packages/web/scripts/promote-web-version.mjs (sketch)
const candidate = parseVersionId(run("pnpm", ["exec", "wrangler", "versions", "upload", ...extraArgs]));
run("pnpm", ["exec", "wrangler", "versions", "deploy", `${previous}@100`, `${candidate}@0`, "-y"]);
const seen = await waitFor(() => readCanary(ORIGIN, token, { "Cloudflare-Workers-Version-Overrides": `holocron-web="${candidate}"` }), (r) => r.version === candidate, 120_000);
```

**Pattern source:** packages/web/proxy.ts:102-111,202-208,333-356; packages/web/wrangler.jsonc:42

**Anti-pattern:** Enabling `workers_dev` or `preview_urls`; probing with status only; a probe that accepts a response from any version; giving the candidate 1% or more before it is judged; taking the override value from the client's request.

## AGENT INSTRUCTIONS (TDD Flow)

Write packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts first, with cases titled `RDR-003-AC1` and `RDR-003-AC2`, and run both verify commands: they fail because `promote-web-version.mjs` does not exist. Before changing proxy.ts, capture the seam as RED evidence: upload a candidate with `--var ORIGIN_BASE_URL:https://origin-docs.invalid`, add it at 0%, request the canary with its version override, record the 200 with the marker, then take the candidate out with `wrangler versions deploy <previous>@100 -y`. Save both under `.tmp/RDR-003/cycle-1/red/`. Then change proxy.ts, wrangler.jsonc and package.json, write the script, and turn both cases GREEN, saving under `.tmp/RDR-003/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1` | exit 0 | The same command after RDR-003 lands: the broken candidate is uploaded, judged and refused; stdout ends `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`; exit 1; `wrangler deployments status` lists only `(100%) <previous id>` and not the refused id; the poll of the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` has 0 lines not ending ` 200`. |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2` | exit 0 | The same command after RDR-003 lands: stdout ends `promoted <candidate id>: canary answered 200 with holocron-canary-serving` then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`; exit 0; `wrangler deployments status` lists only `(100%) <candidate id>`; the third canary request answers `HTTP/2 200` with `x-holocron-cache: HIT`; the poll of the circulating link has 0 lines not ending ` 200`. |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/web/scripts/promote-web-version.mjs packages/web/proxy.ts packages/web/wrangler.jsonc packages/web/package.json packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic (the root config skips packages/web, so this lints the test file) |
| lint (web) | `pnpm -C packages/web exec biome check --no-errors-on-unmatched --diagnostic-level=error scripts/promote-web-version.mjs proxy.ts wrangler.jsonc package.json` | exit 0 | the task's packages/web files with no error-level diagnostic under packages/web/biome.json |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's test file compiles |
| typecheck (web) | `pnpm -C packages/web run typecheck` | exit 0 | a tree where packages/web/proxy.ts compiles with the version binding read through the local env shape (run `pnpm --filter @holocron/web exec next typegen` first if a `vinext build` rewrote `.next/types`) |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where the task's files add no boundary violation |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: The change is in holocron-web's own public cache boundary (proxy.ts), its Worker config and its deploy script, which the reader's specialists own.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/RDR-003/cycle-N/`
- the RED seam capture: the base candidate's override request answering 200 with the marker
- `wrangler deployments status` before and after each case
- the poll logs of the circulating link for both cases
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- a refused candidate never held more than 0% and is absent from the deployment afterwards
- the probe judged only a response carrying the candidate's own `x-holocron-version`
- the override value comes from the binding, never from the request
- the promoted version still caches: the third request reads `x-holocron-cache: HIT`
- `workers_dev` and `preview_urls` are unchanged; `deploy:preview` is unchanged
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** RDR-001 (CANARY_MARKER and readCanary from packages/web/scripts/lib/canary.mjs)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- OPEN OWNER QUESTIONS this task waits on: whether website deploys are gated at all (if the owner says no, this task and gate steps 22-24 are withdrawn, and SHIP-001 keeps FLOW-ARCH05-broken-deploy-previous-serves); the production drill window (steps 22-24 upload and promote on the live site); and whether this task's own checks may touch production while it is built and reviewed (each AC-2 run promotes one rebuilt production version). None is answered yet.
- FUSION F2: SHIP-001 owns FLOW-ARCH05-broken-deploy-previous-serves (the archive door protecting its agents). This task is the reader-protection proof, because at this sprint's position production readers depend on holocron-web, not on holocron-archive. Its proofs poll the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` with gate step 15's expectation.
- EXPANSION: the `x-holocron-version` response header and the probe's wait for the candidate to answer as itself were added when this task was expanded, inside proxy.ts, which the record already writes. They close the gap between creating a 0% entry and every data centre serving it.
- GRADUAL: the candidate is held at 0% and judged with an override, then moved to 100%; no 10% step, because nothing reads reader-traffic signals during it. Rollback is Cloudflare's own `wrangler rollback <id>`, which the script prints; this task does not re-test a stock command (SHIP-001 proves `wrangler rollback` for the archive).
- UNGATED PATH LEFT: `deploy:preview` still runs `vinext build && wrangler deploy` against the same production Worker, because the web-client PRD's landed tests spawn it. The documented deploy is `pnpm -C packages/web run deploy`.
- TYPES: run `pnpm --filter @holocron/web exec next typegen` after any `vinext build` before `pnpm -C packages/web run typecheck` (packages/web/README.md lines 38-44).
- SECURITY: the standing reviewer security-reviewer covers this task (public cache key, inner render, a version override header that must come from the binding). The task's reviewer stays nextjs-reviewer.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "RDR-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_canary": {
   "description": "One document titled `Holocron health canary` in the production archive. Before the Sprint 08 switch that archive is the device platform, reached at `https://holocron.tail011a51.ts.net:44111/mcp` with the bearer `HOLO_KEY_MCP`. It was stored and shared once by `node packages/web/scripts/canary-page.mjs create` through the real `store_document` and `share_document` tools. Its body holds the line `holocron-canary-serving`, and `https://docs.holocrnlib.com/d/<CANARY_TOKEN>` answers 200 with that line. `CANARY_DOCUMENT_ID` and `CANARY_TOKEN` hold the two values `create` printed.",
   "seed_method": "cli",
   "records": [
    "1 shared document titled `Holocron health canary` with `is_public` true and a share token of the form `mcp-<uuid>`",
    "`GET https://docs.holocrnlib.com/d/<CANARY_TOKEN>` answers 200 and its body contains `holocron-canary-serving`"
   ]
  },
  "live_web_deployment": {
   "description": "The production `holocron-web` Worker on `docs.holocrnlib.com`, deployed by `wrangler deploy`. On 2026-11-04 `pnpm -C packages/web exec wrangler deployments status` listed exactly one version, `(100%) ada602b1-34c3-4a6f-b111-5e783f90762a`, created 2026-09-26. Each case records the version at 100% when it starts; that is `<previous id>`.",
   "seed_method": "cli",
   "records": [
    "`wrangler deployments status` lists exactly 1 version at 100%",
    "`packages/web/wrangler.jsonc` has `workers_dev: false`, no `preview_urls`, and the custom domain `docs.holocrnlib.com`"
   ]
  },
  "live_presplit_link": {
   "description": "The operator's circulating pre-split share link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, observed on 2026-11-04 at HEAD 8d5ae5f56 answering HTTP 200 with `<h1 class=\"reading-title\">The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`. Its body does not contain `holocron-canary-serving`. It is read only; nothing writes to it.",
   "seed_method": "recorded_external",
   "records": [
    "`GET https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 200 with the heading text `The Factory as One Harness Runtime`",
    "the same body has 0 occurrences of `holocron-canary-serving`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN production `holocron-web` serving `docs.holocrnlib.com` with one version at 100%, the canary page healthy, and the circulating link polled every 5 seconds WHEN the operator runs `node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid` THEN the candidate is uploaded, added at 0%, probed with its version override and refused: stdout ends `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`, exit 1; `wrangler deployments status` lists only `(100%) <previous id>`; the refused id is in `wrangler versions list`; the poll has 0 lines not ending ` 200`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts",
   "test_function": "RDR-003-AC1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1",
   "positive_example": "The same command after RDR-003 lands: the broken candidate is uploaded, judged and refused; stdout ends `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`; exit 1; `wrangler deployments status` lists only `(100%) <previous id>` and not the refused id; the poll of the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` has 0 lines not ending ` 200`.",
   "red_input": "On base `promote-web-version.mjs` does not exist and `pnpm -C packages/web run deploy` runs `vinext build && wrangler deploy`, which puts a broken build in front of every reader at once. The seam the fix closes: with base proxy.ts, a candidate uploaded with `--var ORIGIN_BASE_URL:https://origin-docs.invalid`, added at 0% and requested on docs.holocrnlib.com with `Cloudflare-Workers-Version-Overrides: holocron-web=\"<candidate id>\"`, answers 200 with `holocron-canary-serving`, because the cache key (proxy.ts line 205) is shared with production and the render subrequest on `env.SELF` (line 354) lands on the 100% version. Capture that response as the RED log before changing proxy.ts.",
   "test_tier": "integration",
   "verification_service": "the real production `holocron-web` Worker on Cloudflare: `wrangler versions upload`, `wrangler versions deploy`, `wrangler deployments status`, and the live canary page on `docs.holocrnlib.com` requested with `Cloudflare-Workers-Version-Overrides`",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real production `holocron-web` Worker on Cloudflare: `wrangler versions upload`, `wrangler versions deploy`, `wrangler deployments status`, and the live canary page on `docs.holocrnlib.com` requested with `Cloudflare-Workers-Version-Overrides`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "RED on base: a candidate uploaded with `--var ORIGIN_BASE_URL:https://origin-docs.invalid`, added to the deployment at 0% and requested on docs.holocrnlib.com with `Cloudflare-Workers-Version-Overrides: holocron-web=\"<candidate id>\"`, answers 200 with `holocron-canary-serving`. Base proxy.ts keys the cache on the shared production path (line 205) and sends the render subrequest through `env.SELF` (line 355), which lands on the 100% version, so the check would promote a version that answers 502 to every reader",
      "the probe checks only HTTP 200 and not the marker",
      "the probe targets a local `wrangler dev` or a stub instead of the uploaded version",
      "the candidate takes any share of reader traffic above 0% before its probe passes"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response",
      "file_artifact"
     ],
     "examples": [
      "stdout `refused 1f2e…: canary answered 502, expected 200 with holocron-canary-serving; readers stay on ada602b1…`",
      "`wrangler deployments status` with one line `(100%) ada602b1-34c3-4a6f-b111-5e783f90762a`",
      "the poll log of the circulating link with 0 lines not ending ` 200`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a circulating share link keeps opening with its own content while a holocron-web candidate is judged on the live hostname by its own render before it takes reader traffic, and that a candidate failing the canary check never serves a reader",
     "examples": [
      "`wrangler versions upload`, then `wrangler versions deploy <previous>@100 <candidate>@0`, then a probe with the version override header",
      "the inner render pinned to the serving version through a `version_metadata` binding, and a cache key that includes the version id"
     ]
    },
    "cases": [
     {
      "start_ref": "live_web_deployment",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POLL_EXPECT='The Factory as One Harness Runtime' POLL_INTERVAL_SECONDS=5 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 docs.holocrnlib.com > poll.log (background)",
        "node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid",
        "pnpm -C packages/web exec wrangler deployments status"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 1",
        "stdout line `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`",
        "`wrangler deployments status` lists exactly 1 version: `(100%) <previous id>`",
        "`grep -cv ' 200$' poll.log` prints `0`"
       ],
       "must_not_observe": [
        "a stdout line starting `promoted`",
        "`<candidate id>` in the deployment's version list",
        "a poll line ending ` 502`",
        "an empty poll log (0 lines)"
       ]
      }
     },
     {
      "start_ref": "production_canary",
      "action": {
       "actor": "cli_user",
       "steps": [
        "node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid",
        "pnpm -C packages/web exec wrangler versions list"
       ]
      },
      "end_state": {
       "must_observe": [
        "the refused `<candidate id>` appears in `wrangler versions list` (it was uploaded and judged, not lost before the check)",
        "`node packages/web/scripts/canary-page.mjs status` still prints `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`"
       ],
       "must_not_observe": [
        "an upload error before the probe (the break must reach the check and be refused there)",
        "`marker holocron-canary-serving absent`",
        "an empty `wrangler versions list`"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same production deployment, the canary healthy and the circulating link polled WHEN the operator runs `node packages/web/scripts/promote-web-version.mjs` with no extra arguments, then requests the canary three times, 3 seconds apart THEN stdout ends `promoted <candidate id>: canary answered 200 with holocron-canary-serving`, then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`, exit 0; `wrangler deployments status` lists only `(100%) <candidate id>`; the third request answers `HTTP/2 200` with `x-holocron-cache: HIT`; the poll has 0 lines not ending ` 200`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts",
   "test_function": "RDR-003-AC2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2",
   "positive_example": "The same command after RDR-003 lands: stdout ends `promoted <candidate id>: canary answered 200 with holocron-canary-serving` then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`; exit 0; `wrangler deployments status` lists only `(100%) <candidate id>`; the third canary request answers `HTTP/2 200` with `x-holocron-cache: HIT`; the poll of the circulating link has 0 lines not ending ` 200`.",
   "red_input": "On base the script does not exist, so `node packages/web/scripts/promote-web-version.mjs` exits 1 with `Cannot find module`. A runner that refuses every candidate fails this case, and so does a cache key that stopped caching (the third request reads `x-holocron-cache: MISS`).",
   "test_tier": "integration",
   "verification_service": "the real production `holocron-web` Worker on Cloudflare and the live canary page on `docs.holocrnlib.com`",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real production `holocron-web` Worker on Cloudflare and the live canary page on `docs.holocrnlib.com`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the promotion step is a stub that refuses every candidate, so a good build never reaches readers",
      "the probe is disconnected from the live hostname and returns a static 200",
      "the version id is not read from the upload output, so the wrong version is promoted",
      "the cache key no longer caches, so the third request reads `x-holocron-cache: MISS`",
      "RED on base: `node packages/web/scripts/promote-web-version.mjs` exits 1 with `Cannot find module`, and `package.json` `deploy` still runs `vinext build && wrangler deploy` with no probe"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "stdout `promoted 3c4d…: canary answered 200 with holocron-canary-serving`",
      "response header `x-holocron-cache: HIT` on the third request"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a candidate that passes the canary check is the only version serving readers afterwards, with no failed reader request during the switch and the public cache still working",
     "examples": [
      "`wrangler versions deploy <candidate>@100` after the probe",
      "one rollback command printed with the previous version id"
     ]
    },
    "cases": [
     {
      "start_ref": "live_web_deployment",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POLL_EXPECT='The Factory as One Harness Runtime' POLL_INTERVAL_SECONDS=5 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 docs.holocrnlib.com > poll.log (background)",
        "node packages/web/scripts/promote-web-version.mjs",
        "pnpm -C packages/web exec wrangler deployments status",
        "curl -s -D - -o /dev/null https://docs.holocrnlib.com/d/$CANARY_TOKEN three times, 3 seconds apart"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 0",
        "stdout line `promoted <candidate id>: canary answered 200 with holocron-canary-serving`",
        "stdout line `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`",
        "`wrangler deployments status` lists exactly 1 version: `(100%) <candidate id>`",
        "the third request answers `HTTP/2 200` with `x-holocron-cache: HIT`",
        "`grep -cv ' 200$' poll.log` prints `0`"
       ],
       "must_not_observe": [
        "a stdout line starting `refused`",
        "`(100%) <previous id>` after the run",
        "a poll line ending ` 502`",
        "an empty poll log (0 lines)"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`promote-web-version.mjs` exits 1 and prints `refused` when the candidate's canary page answers 502.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1",
   "positive_example": "`--var ORIGIN_BASE_URL:https://origin-docs.invalid`: `refused <id>: canary answered 502 …`, exit 1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`wrangler deployments status` lists only the previous version at 100% after a refused candidate.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1",
   "positive_example": "after the refusal: `Version(s):` holds only `(100%) <previous id>`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The poll log of the circulating link `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` has 0 lines not ending ` 200` across a refused candidate.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC1",
   "positive_example": "the poll across the refusal: `grep -cv ' 200$'` prints `0`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`wrangler deployments status` lists only the candidate at 100% after `promote-web-version.mjs` exits 0.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2",
   "positive_example": "an unchanged build: `Version(s):` holds only `(100%) <candidate id>`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The third canary request after promotion carries `x-holocron-cache: HIT`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2",
   "positive_example": "the third canary request after promotion: `x-holocron-cache: HIT`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The poll log of the circulating link has 0 lines not ending ` 200` across a promotion.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-003-web-promotion.e2e.test.ts -t RDR-003-AC2",
   "positive_example": "the poll across the promotion: `grep -cv ' 200$'` prints `0`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/web/scripts/promote-web-version.mjs (NEW)",
   "packages/web/proxy.ts (MODIFY)",
   "packages/web/wrangler.jsonc (MODIFY)",
   "packages/web/package.json (MODIFY)",
   "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/web/scripts/lib/** and packages/web/scripts/canary-page.mjs - RDR-001's; this task imports `readCanary` and `CANARY_MARKER`",
   "packages/web/scripts/poll-circulating-token.sh - RDR-002's; this task's test runs it",
   "packages/web/worker/** and packages/web/app/** - the render and its 502 downgrade stay as they are",
   "packages/web/e2e/** - the web-client PRD's landed lanes, read only",
   "packages/archive/src/**, packages/archive/wrangler.jsonc and packages/monitor/** - other records' Workers"
  ]
 },
 "exclusive_resources": [
  "deploy:holocron-web",
  "canary:docs.holocrnlib.com"
 ],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "RDR-003",
  "commit_sha": "5851ee5034b42db547496c3d59dabdb623b4cc43",
  "done": "`pnpm -C packages/web run deploy` now runs `node scripts/promote-web-version.mjs`, which builds holocron-web, uploads it with `wrangler versions upload` (a version that takes no reader traffic), enters it at 0% with `wrangler versions deploy <previous>@100 <candidate>@0`, probes `https://docs.holocrnlib.com/d/<CANARY_TOKEN>` with `Cloudflare-Workers-Version-Overrides: holocron-web=\"<candidate>\"` until the answer is stamped with the candidate's own `x-holocron-version` (up to 120s), and then either promotes it to 100% with one rollback command or refuses it and takes it out of the deployment. proxy.ts gained the `CF_VERSION_METADATA` binding (declared in wrangler.jsonc) and uses it for three things only: the `caches.default` key becomes `/__public-cache/<version><path>`, the `env.SELF` cache-fill render carries the version override, and every `/d/` response (HIT, MISS, redirect, 502, transient) is stamped `x-holocron-version`; without the binding both the key and the wire are exactly as before. Version at 100% before the drill: `ada602b1-34c3-4a6f-b111-5e783f90762a`; at 100% afterwards: `a2223a85-e27a-4c79-9eab-9db6d4e2c199`. The RED seam (base proxy.ts, candidate `a8261fe0` with `ORIGIN_BASE_URL:https://origin-docs.invalid` at 0%) answered `HTTP/2 200`, `x-holocron-cache: MISS`, marker count 2 — the false pass the gate removes; with the fix the same shape answered `502` stamped with its own id and printed `refused 814508dd-2702-49e4-971e-3cf3e44e3843: canary answered 502, expected 200 with holocron-canary-serving; readers stay on ada602b1-34c3-4a6f-b111-5e783f90762a`; the rebuilt version printed `promoted a2223a85-e27a-4c79-9eab-9db6d4e2c199: canary answered 200 with holocron-canary-serving` then `rollback: pnpm -C packages/web exec wrangler rollback ada602b1-34c3-4a6f-b111-5e783f90762a`, and the operator's circulating link recorded 0 failed opens (6 samples across the refusal, 8 across the promotion).",
  "deviations": [
    "Ran the task's mandated RED-seam capture before changing proxy.ts (upload a candidate with `--var ORIGIN_BASE_URL:https://origin-docs.invalid`, enter at 0%, probe with the override, record the 200 with the marker, remove the candidate). That is a third upload in the drill window beyond AC-1's and AC-2's; it took no reader traffic and was removed.",
    "After AC-1's only run, changed one constant in the test file: the evidence directory is now resolved from the primary checkout (via `--git-common-dir`) instead of the worktree root, so artifacts land in the dispatch's evidence root. No assertion, poller invocation, wrangler call or probe changed. AC-1's artifacts from that run were copied into the evidence root rather than re-running AC-1, which would have uploaded and refused a second production candidate.",
    "`packages/web/node_modules` symlink created in the worktree (gitignored) so `vinext build` can run; see scope_impact."
  ],
  "concerns": [
    "`deploy:preview` still runs the ungated `vinext build && wrangler deploy` against the same production Worker (the task's documented UNGATED PATH LEFT). It is kept because the web-client PRD's landed lanes spawn it, but anyone invoking it still bypasses the canary gate entirely.",
    "`x-holocron-version` is now a public response header on `/d/`, so each reader response advertises the deployed Worker version id. It is an observation aid for the probe, not a secret, but it is new public surface.",
    "The version-scoped cache key means every promotion starts with a cold public cache in each data centre. The first post-promotion canary request read HIT only because the judgement probe had already filled the candidate's own key; a low-traffic document will pay one fill after each promotion.",
    "`wrangler versions upload` does not apply triggers: routes and the custom domain are untouched by this flow (confirmed in the upload output), which is what makes the promotion traffic-only, but it also means a future route change still needs `wrangler triggers deploy`."
  ],
  "findings": [
    "The RED seam is sharper than the task's description: the base candidate's override request answered `x-holocron-cache: MISS` and then returned production-rendered bytes, i.e. a 0% candidate was actively FILLING production's shared cache entry. The versioned key removes both the read and the write.",
    "A 0% entry is Cloudflare's documented smoke-test shape and was accepted first try (`SUCCESS Deployed holocron-web version ada602b1… at 100% and version … at 0%`); the version override reached the 0% candidate on the first probe in both AC-1 and AC-2, so no fallback above 0% was ever considered.",
    "`wrangler versions upload --dry-run` reports `env.CF_VERSION_METADATA (Worker Version Metadata)`, confirming vinext's generated `dist/server/wrangler.json` projects the new binding from wrangler.jsonc — worth checking before trusting a new binding through the vinext/Cloudflare build path."
  ],
  "scope_impact": [
    {
      "target": "environment (not committed)",
      "found": "`vinext build` aborts in a worktree: vinext requires react>=19.2.6, and the shared install hoists react 19.2.0 at the root while the lockfile nests packages/web/node_modules/react@19.2.8 in the primary checkout. A worktree's node_modules is a symlink to the primary root, so it never sees that nested layer and vinext tries `pnpm add react@latest react-dom@latest`, which fails with ERR_PNPM_UNEXPECTED_VIRTUAL_STORE.",
      "change": "Added a gitignored `packages/web/node_modules` symlink in this worktree pointing at the primary checkout's `packages/web/node_modules` (react 19.2.8, react-dom 19.2.8 — exactly the lockfile layout). No package version, no lockfile and no shared file was edited; the repair is machine-local and must be repeated for any other worktree that builds @holocron/web."
    }
  ],
  "feedback": [
    "The task's CRITICAL CONSTRAINTS were precise enough to implement without guessing, and the `x-holocron-version` requirement was the difference between a gate and a coin flip: without it the probe cannot tell a refused candidate from a request Cloudflare routed by percentage.",
    "Two things would have saved time if the task had said them: that the shared install cannot build @holocron/web in a worktree (react 19.2.0 installed vs 19.2.8 declared), and that a worktree has no `.env`, so every live-evidence lane needs the primary checkout's copy."
  ]
}
```
