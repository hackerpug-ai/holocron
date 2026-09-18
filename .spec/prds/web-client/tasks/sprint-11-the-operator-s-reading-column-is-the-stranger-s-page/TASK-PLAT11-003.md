# PLAT11-003 — Ship the device to production first: deploy the sprint's merge SHA to the holocron host through the release-archive pipeline, pure-forward (which also ships sprints 08-10's device changes), verified live

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: a890c55f0241bdd639ed5e7c985d5d231180d9cf
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

Land the merge SHA carrying PLAT11-001 and PLAT11-002 on the holocron host with the release-archive recipe SHELL07-002 proved (git archive → host .tmp/releases/<sha>/src → stageExactRelease → deploy:apply with HOLO_SECRETS_PATH and the host .env sourced, from a packages/-layout cwd), after a pure-forward check against the running revision and after recording that revision as the rollback target. Then `deploy:verify --portable --json` must print ok:true. Then, on the host, with the web key read from the host store and only its fingerprint printed: tools/call get_document for one real archive document returns category, publishedAt, updatedAt and shareUrl keys; GET /api/documents/<a real document with an asset>/assets/<its file id> answers 200 with sha256 equal to file_objects.content_hash (ids from a read-only psql on the host); the web key on /api/documents/<id> stays 403. Record releaseTree, sourceRevision, previousRevision and deployedAt in .tmp/PLAT11-003/deploy.json. This runs before EDGE11-001 deploys the Worker: a Worker whose asset route reaches an old device shows every figure as '(image unavailable)'. Proof: gate steps 57 and 58, and first contact.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Record previousRevision, previousImage, previousReleaseTree and the rollback command in deploy.json, and capture the RED host probe, BEFORE deploy:apply; refuse to deploy unless the pure-forward count is 0, the migration diff is empty and security-reviewer's PLAT11-002 verdict is APPROVED.
- NEVER: Never print, log or write a key value: keys are read on the host from the host store inside the probe, and only keyFingerprint output leaves it.
- NEVER: Never write to production data or the secret store: probes are SELECTs and GETs/initialize only; never `docker compose down -v`, never a secret put or rewrite.
- NEVER: Never let a default, pre-push or CI run reach production: the lane probes the host only with HOLO_DEPLOY_LIVE=1, fails closed with its named refusal otherwise, and never uses it.skip.
- STRICTLY: Run deploy:apply and deploy:verify only from <REL>/<SHA>/src (the packages layout), with HOLO_SECRETS_PATH naming the canonical host store; a services/-layout tree mis-mounts the store.

## SPECIFICATION

**Objective:** Make the production device the operator's app talks to run this sprint's get_document fields and document-asset route (and every committed device change since sprint 07) before the Worker ships, with a recorded, full rollback target.

**Success state:** The holocron host runs the sprint SHA (container label equals deploy.json sourceRevision), deploy:verify --portable --json from the release tree prints ok true, live get_document returns the new fields, the web key reaches the asset route (404 not_found where it was 403 forbidden) while every other key and path keeps its answer, and no key was rotated or written anywhere.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_before** (recorded_external): the real holocron host as it runs before this task (observed read-only 2026-09-18): holocron-production (12 services) on localhost:5000/holocron-platform@sha256:77a8b02053df1262b8d43ab45c98acdede7c5ec53cd2faf122fee37acdeda7a3, label io.holocron.source-revision 7d598258480c7f54ac39694ccf2cd110d5f58ed5, started 2026-09-14T21:34:23Z; release tree /Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/ (src/, out/image-lock.json, src/.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json)
  - running label io.holocron.source-revision `7d598258480c7f54ac39694ccf2cd110d5f58ed5` (sprint 07's SHELL07-002 deploy)
  - production Postgres (database holocron): `1785` documents, `66` public, `0` document_assets rows, `1155` file_objects (0 with an image/* mime type)
  - get_document answers without category, researchType, publishedAt, updatedAt or shareUrl
  - the web key on /api/documents/<id>/assets/<id> answers `403` with `"error":"forbidden"` (web reaches /mcp only)
- **sprint_merge_sha** (cli): main at dispatch, carrying the PLAT11-001 and PLAT11-002 merges (the deploy SHA); checked on the laptop with git plumbing only (never merge-base, which the subagent guard blocks)
  - `git show <SHA>:packages/platform/src/http/hono-app.ts` contains `/api/documents/:documentId/assets/:fileObjectId`
  - `git rev-list --count <SHA>..7d598258480c7f54ac39694ccf2cd110d5f58ed5` prints `0` (the running revision is an ancestor: pure-forward)
  - `git diff --name-only 7d598258480c7f54ac39694ccf2cd110d5f58ed5 <SHA> -- packages/platform/src/db/migrations` prints nothing (0 migrations, so an image rollback is a full rollback; 0 as of 18c55dddf)
  - `git rev-list --count 7d598258480c7f54ac39694ccf2cd110d5f58ed5..<SHA>` prints at least `158` (18c55dddf) — sprints 08-10's device changes and the fulcrum binding-measure changes ride along
- **production_after** (cli): the same host after the release-archive deploy of <SHA>: .tmp/PLAT11-003/deploy.json written on the laptop; the release tree <REL>/<SHA>/src holds the archive, out/image-lock.json and the new deployment record
  - deploy.json keys: releaseTree, sourceRevision, previousRevision, previousImage, previousReleaseTree, imageDigest, deployedAt, keyFingerprints, securityReview, rollbackCommand
  - releaseTree = `/Users/holocron/Projects/holocron/.tmp/releases/<SHA>/src` and previousReleaseTree = `/Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/src`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Pure-forward preflight and the rollback target are recorded before deploy:apply

**GIVEN** production before this task, and main at dispatch carrying PLAT11-001 and PLAT11-002  
**WHEN** the task reads the running label, runs the pure-forward and migration checks, captures the pre-deploy host probe, then deploys  
**THEN** deploy.json names a previousRevision equal to the pre-deploy label, an existing previousReleaseTree whose image lock carries it, a pure-forward count of 0, 0 migrations, an APPROVED security review, and a RED probe captured before deployedAt

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` |
| Test function | `PLAT11-003 AC-1` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only
- **negative control** — would fail if:
  - the deploy SHA is a laptop line missing a running production commit (pure-forward count not 0), silently rolling it back
  - the rollback target is not recorded (previousRevision or previousReleaseTree absent) or points at a tree whose lock names a different revision
  - the RED probe is captured after deploy:apply (a static post-deploy file stands in for the before state)
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `production_before` · actor: cli_user
  - step: read .tmp/PLAT11-003/deploy.json and .tmp/PLAT11-003/red/host-probe.json
  - step: ssh holocron: read {previousReleaseTree}/../out/image-lock.json sourceRevision
  - step: git rev-list --count <sourceRevision>..<previousRevision>; git diff --name-only <previousRevision> <sourceRevision> -- packages/platform/src/db/migrations
  - must_observe: deploy.json `previousRevision` equals the pre-deploy label (`7d598258480c7f54ac39694ccf2cd110d5f58ed5` if nothing else deployed first) and differs from `sourceRevision`
  - must_observe: the previous image lock's `sourceRevision` equals `previousRevision`
  - must_observe: pure-forward count `0` and migration diff lines `0`
  - must_observe: `securityReview` begins `APPROVED` (security-reviewer's PLAT11-002 verdict, risk 22)
  - must_observe: red/host-probe.json `capturedAt` is earlier than deploy.json `deployedAt`
  - must_not_observe: a missing deploy.json or an empty previousRevision
  - must_not_observe: a pure-forward count above 0
  - must_not_observe: no securityReview entry

</details>

### AC-2 — The host runs the sprint SHA and deploy:verify certifies it live

**GIVEN** the host after the release-archive deploy  
**WHEN** the test reads the running container label, re-runs deploy:verify --portable --json from the release tree as a real subprocess, and reads the new deployment record  
**THEN** the label equals deploy.json sourceRevision, verify prints ok true with every dimension ok, and the record names the same revision and the previous image

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` |
| Test function | `PLAT11-003 AC-2` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only
- **negative control** — would fail if:
  - deploy:apply ran from a services/-layout tree (the SHELL07-002 mis-mount), leaving the old revision running or the store mounted at the wrong path
  - deploy.json is written from the plan instead of the host (a hardcoded sourceRevision the running label does not carry)
  - deploy:verify is read from a stale log instead of re-run live
- **evidence**: stdout (capture required: True)
- **case 1** — start `production_after` · actor: cli_user
  - step: ssh holocron: docker inspect holocron-production-mastra-1 --format '{{ index .Config.Labels "io.holocron.source-revision" }}'
  - step: ssh holocron: cd <releaseTree> && bun packages/platform/src/cli/holo.ts deploy:verify --portable --json
  - step: ssh holocron: read <releaseTree>/.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json sourceRevision and previousImage
  - must_observe: the running label equals deploy.json `sourceRevision` (40 hex) and `git show <sourceRevision>:packages/platform/src/http/hono-app.ts` contains `/api/documents/:documentId/assets/:fileObjectId`
  - must_observe: deploy:verify prints `"ok": true` and `"verification_dimension_count": 15` with 15 dimensions `"ok": true`
  - must_observe: the deployment record's `previousImage` equals deploy.json `previousImage` (`localhost:5000/holocron-platform@sha256:77a8b02053df1262b8d43ab45c98acdede7c5ec53cd2faf122fee37acdeda7a3` if nothing else deployed first)
  - must_not_observe: the label still `7d598258480c7f54ac39694ccf2cd110d5f58ed5` (no deploy happened)
  - must_not_observe: `"ok": false` or any dimension false
  - must_not_observe: an empty deployment record

</details>

### AC-3 — Production get_document carries the reading-column fields

**GIVEN** the deployed host  
**WHEN** the host probe calls tools/call get_document with the web key for the newest public document and the newest private document picked by read-only psql  
**THEN** the public answer carries category, researchType, publishedAt, updatedAt and shareUrl, isPublic true and a shareUrl equal to the canonical URL of its stored token; the private answer carries isPublic false and shareUrl null

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` |
| Test function | `PLAT11-003 AC-3` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only
- **negative control** — would fail if:
  - the running image predates PLAT11-001 (the RED probe's key set unchanged after the deploy)
  - shareUrl is built from a hardcoded token or host instead of the row's share_token
  - the probe reads a stub or cached answer instead of calling the live /mcp
- **evidence**: api_response (capture required: True)
- **case 1** — start `production_after` · actor: api_client
  - step: ssh holocron with .tmp/PLAT11-003/host-probe.mjs piped to `bun -e "$(cat)"` inside <releaseTree>, HOLO_SECRETS_PATH set to the host store
  - step: psql: `SELECT id::text, share_token, length(content) FROM documents WHERE is_public AND share_token IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1` and the same for NOT COALESCE(is_public, false)
  - step: POST <serveUrl>/mcp tools/call get_document for both ids with the web key; record key names, booleans and lengths only
  - must_observe: the public answer's structuredContent keys include `category`, `researchType`, `publishedAt`, `updatedAt`, `shareUrl` and the ten existing keys
  - must_observe: `isPublic: true` and `shareUrlMatchesToken: true` (shareUrl === 'https://docs.holocrnlib.com/d/' + share_token)
  - must_observe: `contentLengthMatches: true` against psql length(content)
  - must_observe: the private answer: `isPublic: false`, `shareUrl: null`
  - must_not_observe: an empty structuredContent, or an answer missing the `shareUrl` key (the sprint-07 image still answering)
  - must_not_observe: `isPublic: null`
  - must_not_observe: any document content, title or share token written into evidence

</details>

### AC-4 — Production serves the asset route to the web key and keeps it gated

**GIVEN** the deployed host, whose Postgres holds 0 document_assets rows  
**WHEN** the host probe requests /api/documents/<newest public document>/assets/<newest file_objects id> with the web key, with no key and with the mcp key, the web key on /api/documents/<id>, and POST /mcp initialize with the web key  
**THEN** web 404 not_found (the RED probe recorded 403 forbidden), no key 401, mcp 403, web on /api/documents/<id> 403, /mcp initialize 200

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` |
| Test function | `PLAT11-003 AC-4` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only
- **negative control** — would fail if:
  - the route is absent from the deployed image (PLAT11-002 missing), so the web key still answers the RED probe's `403` forbidden
  - the route is served above the key gate, so the unkeyed request answers 404 instead of 401
  - the widening is prefix-wide, so /api/documents/<id> answers the web key
- **evidence**: api_response (capture required: True)
- **case 1** — start `production_after` · actor: api_client
  - step: psql: newest public document id and newest file_objects id; `SELECT count(*) FROM document_assets`
  - step: GET <serveUrl>/api/documents/<doc>/assets/<file> with the web key, with no key, and with the mcp key
  - step: GET <serveUrl>/api/documents/<doc> with the web key; POST <serveUrl>/mcp initialize with the web key
  - must_observe: web key → `404` `application/json` with `"error":"not_found"` (red/host-probe.json recorded `403` with `"error":"forbidden"`)
  - must_observe: no key → `401`; mcp key → `403`; web key on /api/documents/<doc> → `403`
  - must_observe: web key /mcp initialize → `200`
  - must_observe: document_assets count recorded (`0` on 2026-09-18)
  - must_not_observe: web `403` after the deploy (the pre-deploy signature)
  - must_not_observe: an unkeyed `404` or `200`
  - must_not_observe: no RED probe to compare against

</details>

### AC-5 — No secret rotated and no credential written

**GIVEN** the pre-deploy and post-deploy host probes  
**WHEN** the test compares the store's key names and web-key fingerprint before and after, and counts the web and mcp key values in every file under .tmp/PLAT11-003 on the host  
**THEN** the key-name list and web fingerprint are identical before and after, and the value count is 0 with fingerprints present

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` |
| Test function | `PLAT11-003 AC-5` |
| Tier | `integration` |
| Verification service | the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only |
| Surface policy | `None` |
| Verify | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only
- **negative control** — would fail if:
  - the deploy regenerates or rewrites a key (a fingerprint that changed, so every Worker call 401s)
  - a probe prints a raw key into a log or deploy.json (a count above 0)
  - the count runs against an empty evidence set (0 files scanned proves nothing)
- **evidence**: stdout (capture required: True)
- **case 1** — start `production_after` · actor: cli_user
  - step: compare red/host-probe.json and green/host-probe.json `storeKeyNames` and `keyFingerprints.web`
  - step: tar the files under .tmp/PLAT11-003 and pipe them to a host probe that loads /Users/holocron/Projects/holocron/services/platform/config/secrets.yaml and prints only the file count and the number of occurrences of the HOLO_KEY_WEB and HOLO_KEY_MCP values
  - must_observe: identical `storeKeyNames` lists before and after, and the same `keyFingerprints.web` (4…4 form)
  - must_observe: scanned files at least `5` (deploy.json, both probes, apply and verify logs)
  - must_observe: key-value occurrences `0`
  - must_not_observe: a changed web fingerprint
  - must_not_observe: an empty scanned-file set
  - must_not_observe: a raw key value in any evidence file

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | deploy.json records previousRevision (equal to the pre-deploy label and to the previous image lock), previousReleaseTree, pure-forward 0, 0 migrations, an APPROVED security review and a RED probe captured before deployedAt. | AC-1 | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-1"` |
| TC-2 | The running label equals deploy.json sourceRevision, whose tree carries the PLAT11-002 route, and a live deploy:verify --portable --json prints ok true with 15 dimensions ok. | AC-2 | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-2"` |
| TC-3 | Live get_document on production returns the five new keys for a public document with shareUrl matching its token, and isPublic false with shareUrl null for a private one. | AC-3 | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-3"` |
| TC-4 | On production the web key gets 404 not_found on the asset route (RED 403), no key 401, mcp 403, web on /api/documents/<id> 403, and /mcp initialize 200. | AC-4 | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-4"` |
| TC-5 | The store's key names and web fingerprint are unchanged across the deploy, and 0 key values occur in at least 5 evidence files. | AC-5 | `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 AC-5"` |
| TC-6 | Without HOLO_DEPLOY_LIVE the lane never reaches the host: under CI=true it registers only the passing closed-gate test, and elsewhere AC-1 to AC-5 fail with the named refusal; 0 ssh children either way. | AC-5 | `env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t "PLAT11-003 deploy-live gate"` |

## READING LIST (canonical pattern first)

- `/Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/stage.sh (on the holocron host)` :1-22 — [PRIMARY PATTERN] the stageExactRelease invocation from the archived src tree, to copy with the new SHA and previous image
- `.tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/landed-handoffs.md` :308-356 — SHELL07-002's handoff: the release-archive recipe, HOLO_SECRETS_PATH + .env, the services/-layout mis-mount, ok:true-while-401, fingerprint ySy3…iiu1
- `packages/platform/src/cli/holo.ts` :1643-1740 — deploy:apply and deploy:verify flags; deploy:verify --portable reads the record at <cwd>/.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json
- `packages/platform/src/deploy/production-deploy.ts` :31-35, 736-760, 1422-1424 — the project name, the io.holocron.source-revision label, the secrets mount destination, the record path
- `packages/platform/src/http/middleware/scoped-key.ts` :47-51 — keyFingerprint, the only rendering of a key the evidence may carry; loadSecretsFile (config/secrets.ts:140) reads the store on the host

## GUARDRAILS

**WRITE-ALLOWED:**

- `.tmp/PLAT11-003/** (NEW — deploy.json, deploy logs, host probe output)`
- `packages/platform/tests/integration/sprint-11/deploy-live.test.ts (NEW)`

**WRITE-PROHIBITED:**

- packages/** except packages/platform/tests/integration/sprint-11/deploy-live.test.ts
- .github/**
- vitest.workspace.ts

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-AUTH-03
- provides:
  - production device serving PLAT11-001's fields and PLAT11-002's route
  - .tmp/PLAT11-003/deploy.json {releaseTree, sourceRevision, previousRevision, deployedAt}
  - deploy.json also carries previousImage, previousReleaseTree, imageDigest, keyFingerprints, securityReview and rollbackCommand; releaseTree is the `src` directory, so SPRINT step 57's `cd <releaseTree> && bun packages/platform/src/cli/holo.ts deploy:verify --portable --json` works verbatim
- consumes:
  - PLAT11-001
  - PLAT11-002

**Boundary contracts:**

- pure-forward: the running device SHA is an ancestor of the deployed SHA, so no sprint 08-10 device change is rolled back
- no secret rotation: the web key is read from the host store and only its fingerprint is printed
- every host probe is read-only; rollback target (previous release tree) recorded before deploy:apply
- security review of PLAT11-002's widening is approved before this runs (risk 22)
- the recipe is SHELL07-002's, verbatim in shape: `git archive --format=tar <SHA>` on the laptop → scp to /Users/holocron/Projects/holocron/.tmp/releases/<SHA>/src.tar → untar to src/ → a stage.sh like /Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/stage.sh (stageExactRelease with ASSUME_CLEAN_ARCHIVE=1, HOLO_OCI_REGISTRY=localhost:5000, previousImage = the running image) → deploy:apply --authorize --release /Users/holocron/Projects/holocron/.tmp/releases/<SHA>/out/image-lock.json --base-url https://holocron.tail011a51.ts.net:44111 --target holocron --json, run from /Users/holocron/Projects/holocron/.tmp/releases/<SHA>/src with HOLO_SECRETS_PATH=/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml, HOLO_SECRET_STORE_ROOT set to its directory, and /Users/holocron/Projects/holocron/.env sourced
- never from a services/-layout tree (the SHELL07-002 mis-mount: deploy:verify printed ok:true while the web key answered 401, so the live probes, not verify alone, are the oracle)
- 0 files may differ under packages/platform/src/db/migrations between previousRevision and the SHA; if any do, the task STOPS and asks, because an image rollback would no longer be a full rollback
- evidence holds ids, statuses, key names, booleans, lengths, hashes and fingerprints only: never a key value, a share token, a document title or document content from production
- the lane packages/platform/tests/integration/sprint-11/deploy-live.test.ts touches production only when HOLO_DEPLOY_LIVE=1: with the flag it registers AC-1 to AC-5 against the live host; without it under CI=true (ci-integration.yml collects every tests/integration file with PLATFORM_IT=1 and has no route to the holocron host) it registers exactly one passing test, `PLAT11-003 deploy-live gate stays closed in CI`, asserting the gate throws its refusal and 0 ssh children were spawned; without it anywhere else it registers AC-1 to AC-5 and each fails in its first line with `PLAT11-003 deploy-live refuses to probe the production holocron host: set HOLO_DEPLOY_LIVE=1 (never in CI)`. Registration is conditional (the itLive pattern, sprint-10/list-documents-filters.test.ts:44-50), never it.skip, so no filtered run passes green without probing

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .spec/prds/web-client/tasks/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/TASK-SHELL07-002.md
- AGENTS.md

**Interaction notes:**

- Runs in wave B after PLAT11-001 and PLAT11-002 merge and security-reviewer approves PLAT11-002; EDGE11-001 (wave F) reads deploy.json and halts without it; gate step 57 cds into deploy.json's releaseTree on the host and re-runs deploy:verify; step 58 probes the Access front on the new path. The lane is the vitest file packages/platform/tests/integration/sprint-11/deploy-live.test.ts (the one packages/ path this task may write), run from the repo root as `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts`; it spawns `ssh -o BatchMode=yes holocron` with .tmp/PLAT11-003/host-probe.mjs on stdin for the post-deploy side and compares with red/host-probe.json. The integration project collects every file under tests/integration and CI runs it with PLATFORM_IT=1, so the file is gated on HOLO_DEPLOY_LIVE (see the last boundary contract): CI stays green without touching production, and a local run without the flag fails closed by name. The apply is a cold recreate of 12 services (about a 1-minute device blip for the phone app and every MCP client). OBSERVED 2026-09-18 (read-only): production holds 1,785 documents, 66 public, 0 document_assets rows and 1,155 file_objects, none image/*; only 3 documents carry markdown images, all absolute remote URLs, none public. So the asset route has no production subject (AC-4 proves it live by its 403→404 delta, not by bytes), and SPRINT step 61's `one of your own documents that you know contains images and that you have already shared` does not exist in production today — the orchestrator must re-word step 61 before the gate.

**Pattern:** Record the rollback target and RED before touching production; stage from an exact git archive; apply and verify from the archive's packages-layout tree; prove the new behavior live with fingerprint-only host probes.

**Pattern source:** `/Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/stage.sh; .tmp/SHELL07-002/cycle-1/green/deploy-apply.log; packages/platform/src/cli/holo.ts:1643-1740; packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts:44-50`

**Anti-pattern:** Deploying from the stale host clone or a services/-layout tree, trusting deploy:verify alone, cherry-picking or merging on the host, printing a key, writing a canary document into production, deploying before the security review, or a lane that goes green (skip, empty filter) without probing the host.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **PLAT11-003 lane (own file, live)**: `env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts` — exit 0; `Test Files  1 passed (1)`; 5 tests passed against the live host, 0 skipped
- **closed gate, local**: `./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts` — exit 1; 5 failed, each naming `set HOLO_DEPLOY_LIVE=1`; 0 ssh children spawned
- **closed gate, CI shape**: `env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts` — exit 0; 1 passed: `PLAT11-003 deploy-live gate stays closed in CI`; 0 ssh children spawned
- **RED evidence (before apply)**: `ssh -o BatchMode=yes holocron 'cd /Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/src && HOLO_SECRETS_PATH=/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml /Users/holocron/.bun/bin/bun -e "$(cat)"' < .tmp/PLAT11-003/host-probe.mjs > .tmp/PLAT11-003/red/host-probe.json` — get_document without the five new keys; web key on the asset route `403` forbidden; fingerprints only
- **live verify (gate step 57)**: `ssh holocron 'cd <releaseTree> && bun packages/platform/src/cli/holo.ts deploy:verify --portable --json'` — `"ok": true`
- **typecheck**: `pnpm typecheck` — exit 0
- **lint**: `pnpm biome check packages/platform/tests/integration/sprint-11/deploy-live.test.ts` — exit 0
- **scope**: `git diff --name-only main...HEAD` — only packages/platform/tests/integration/sprint-11/deploy-live.test.ts and .tmp/PLAT11-003/** paths
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: cloudflare-workers-planner's EDGE11-001 shape puts the device deploy with the device implementer (SHELL07-002 precedent: 'deploy to the mini, verify live' belonged to the device task) and has EDGE11-001 prove it landed; the device leg is one failure mode, the Worker leg another, so it is its own task.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: PLAT11-001, PLAT11-002 · blocks: EDGE11-001

## CODING STANDARDS

- AGENTS.md § Deploy Policy (read with SHELL07-002's corrections)
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- vitest.workspace.ts:98-127 (the integration lane's collection and env contract; read-only)

## NOTES

- human_test_hook: production-device-serves-reading-fields

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT11-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_before": {
   "description": "the real holocron host as it runs before this task (observed read-only 2026-09-18): holocron-production (12 services) on localhost:5000/holocron-platform@sha256:77a8b02053df1262b8d43ab45c98acdede7c5ec53cd2faf122fee37acdeda7a3, label io.holocron.source-revision 7d598258480c7f54ac39694ccf2cd110d5f58ed5, started 2026-09-14T21:34:23Z; release tree /Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/ (src/, out/image-lock.json, src/.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json)",
   "seed_method": "recorded_external",
   "records": [
    "running label io.holocron.source-revision `7d598258480c7f54ac39694ccf2cd110d5f58ed5` (sprint 07's SHELL07-002 deploy)",
    "production Postgres (database holocron): `1785` documents, `66` public, `0` document_assets rows, `1155` file_objects (0 with an image/* mime type)",
    "get_document answers without category, researchType, publishedAt, updatedAt or shareUrl",
    "the web key on /api/documents/<id>/assets/<id> answers `403` with `\"error\":\"forbidden\"` (web reaches /mcp only)"
   ]
  },
  "sprint_merge_sha": {
   "description": "main at dispatch, carrying the PLAT11-001 and PLAT11-002 merges (the deploy SHA); checked on the laptop with git plumbing only (never merge-base, which the subagent guard blocks)",
   "seed_method": "cli",
   "records": [
    "`git show <SHA>:packages/platform/src/http/hono-app.ts` contains `/api/documents/:documentId/assets/:fileObjectId`",
    "`git rev-list --count <SHA>..7d598258480c7f54ac39694ccf2cd110d5f58ed5` prints `0` (the running revision is an ancestor: pure-forward)",
    "`git diff --name-only 7d598258480c7f54ac39694ccf2cd110d5f58ed5 <SHA> -- packages/platform/src/db/migrations` prints nothing (0 migrations, so an image rollback is a full rollback; 0 as of 18c55dddf)",
    "`git rev-list --count 7d598258480c7f54ac39694ccf2cd110d5f58ed5..<SHA>` prints at least `158` (18c55dddf) — sprints 08-10's device changes and the fulcrum binding-measure changes ride along"
   ]
  },
  "production_after": {
   "description": "the same host after the release-archive deploy of <SHA>: .tmp/PLAT11-003/deploy.json written on the laptop; the release tree <REL>/<SHA>/src holds the archive, out/image-lock.json and the new deployment record",
   "seed_method": "cli",
   "records": [
    "deploy.json keys: releaseTree, sourceRevision, previousRevision, previousImage, previousReleaseTree, imageDigest, deployedAt, keyFingerprints, securityReview, rollbackCommand",
    "releaseTree = `/Users/holocron/Projects/holocron/.tmp/releases/<SHA>/src` and previousReleaseTree = `/Users/holocron/Projects/holocron/.tmp/releases/7d598258480c7f54ac39694ccf2cd110d5f58ed5/src`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/deploy-live.test.ts",
   "test_function": "PLAT11-003 AC-1",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the deploy SHA is a laptop line missing a running production commit (pure-forward count not 0), silently rolling it back",
      "the rollback target is not recorded (previousRevision or previousReleaseTree absent) or points at a tree whose lock names a different revision",
      "the RED probe is captured after deploy:apply (a static post-deploy file stands in for the before state)"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_before",
      "action": {
       "actor": "cli_user",
       "steps": [
        "read .tmp/PLAT11-003/deploy.json and .tmp/PLAT11-003/red/host-probe.json",
        "ssh holocron: read {previousReleaseTree}/../out/image-lock.json sourceRevision",
        "git rev-list --count <sourceRevision>..<previousRevision>; git diff --name-only <previousRevision> <sourceRevision> -- packages/platform/src/db/migrations"
       ]
      },
      "end_state": {
       "must_observe": [
        "deploy.json `previousRevision` equals the pre-deploy label (`7d598258480c7f54ac39694ccf2cd110d5f58ed5` if nothing else deployed first) and differs from `sourceRevision`",
        "the previous image lock's `sourceRevision` equals `previousRevision`",
        "pure-forward count `0` and migration diff lines `0`",
        "`securityReview` begins `APPROVED` (security-reviewer's PLAT11-002 verdict, risk 22)",
        "red/host-probe.json `capturedAt` is earlier than deploy.json `deployedAt`"
       ],
       "must_not_observe": [
        "a missing deploy.json or an empty previousRevision",
        "a pure-forward count above 0",
        "no securityReview entry"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-003-AC-1",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN production before this task, and main at dispatch carrying PLAT11-001 and PLAT11-002 WHEN the task reads the running label, runs the pure-forward and migration checks, captures the pre-deploy host probe, then deploys THEN deploy.json names a previousRevision equal to the pre-deploy label, an existing previousReleaseTree whose image lock carries it, a pure-forward count of 0, 0 migrations, an APPROVED security review, and a RED probe captured before deployedAt"
  },
  {
   "id": "AC-2",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/deploy-live.test.ts",
   "test_function": "PLAT11-003 AC-2",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "deploy:apply ran from a services/-layout tree (the SHELL07-002 mis-mount), leaving the old revision running or the store mounted at the wrong path",
      "deploy.json is written from the plan instead of the host (a hardcoded sourceRevision the running label does not carry)",
      "deploy:verify is read from a stale log instead of re-run live"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "cli_user",
       "steps": [
        "ssh holocron: docker inspect holocron-production-mastra-1 --format '{{ index .Config.Labels \"io.holocron.source-revision\" }}'",
        "ssh holocron: cd <releaseTree> && bun packages/platform/src/cli/holo.ts deploy:verify --portable --json",
        "ssh holocron: read <releaseTree>/.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json sourceRevision and previousImage"
       ]
      },
      "end_state": {
       "must_observe": [
        "the running label equals deploy.json `sourceRevision` (40 hex) and `git show <sourceRevision>:packages/platform/src/http/hono-app.ts` contains `/api/documents/:documentId/assets/:fileObjectId`",
        "deploy:verify prints `\"ok\": true` and `\"verification_dimension_count\": 15` with 15 dimensions `\"ok\": true`",
        "the deployment record's `previousImage` equals deploy.json `previousImage` (`localhost:5000/holocron-platform@sha256:77a8b02053df1262b8d43ab45c98acdede7c5ec53cd2faf122fee37acdeda7a3` if nothing else deployed first)"
       ],
       "must_not_observe": [
        "the label still `7d598258480c7f54ac39694ccf2cd110d5f58ed5` (no deploy happened)",
        "`\"ok\": false` or any dimension false",
        "an empty deployment record"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-003-AC-2",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the host after the release-archive deploy WHEN the test reads the running container label, re-runs deploy:verify --portable --json from the release tree as a real subprocess, and reads the new deployment record THEN the label equals deploy.json sourceRevision, verify prints ok true with every dimension ok, and the record names the same revision and the previous image"
  },
  {
   "id": "AC-3",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/deploy-live.test.ts",
   "test_function": "PLAT11-003 AC-3",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-3\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the running image predates PLAT11-001 (the RED probe's key set unchanged after the deploy)",
      "shareUrl is built from a hardcoded token or host instead of the row's share_token",
      "the probe reads a stub or cached answer instead of calling the live /mcp"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "api_client",
       "steps": [
        "ssh holocron with .tmp/PLAT11-003/host-probe.mjs piped to `bun -e \"$(cat)\"` inside <releaseTree>, HOLO_SECRETS_PATH set to the host store",
        "psql: `SELECT id::text, share_token, length(content) FROM documents WHERE is_public AND share_token IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1` and the same for NOT COALESCE(is_public, false)",
        "POST <serveUrl>/mcp tools/call get_document for both ids with the web key; record key names, booleans and lengths only"
       ]
      },
      "end_state": {
       "must_observe": [
        "the public answer's structuredContent keys include `category`, `researchType`, `publishedAt`, `updatedAt`, `shareUrl` and the ten existing keys",
        "`isPublic: true` and `shareUrlMatchesToken: true` (shareUrl === 'https://docs.holocrnlib.com/d/' + share_token)",
        "`contentLengthMatches: true` against psql length(content)",
        "the private answer: `isPublic: false`, `shareUrl: null`"
       ],
       "must_not_observe": [
        "an empty structuredContent, or an answer missing the `shareUrl` key (the sprint-07 image still answering)",
        "`isPublic: null`",
        "any document content, title or share token written into evidence"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-003-AC-3",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the deployed host WHEN the host probe calls tools/call get_document with the web key for the newest public document and the newest private document picked by read-only psql THEN the public answer carries category, researchType, publishedAt, updatedAt and shareUrl, isPublic true and a shareUrl equal to the canonical URL of its stored token; the private answer carries isPublic false and shareUrl null"
  },
  {
   "id": "AC-4",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/deploy-live.test.ts",
   "test_function": "PLAT11-003 AC-4",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-4\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the route is absent from the deployed image (PLAT11-002 missing), so the web key still answers the RED probe's `403` forbidden",
      "the route is served above the key gate, so the unkeyed request answers 404 instead of 401",
      "the widening is prefix-wide, so /api/documents/<id> answers the web key"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "api_client",
       "steps": [
        "psql: newest public document id and newest file_objects id; `SELECT count(*) FROM document_assets`",
        "GET <serveUrl>/api/documents/<doc>/assets/<file> with the web key, with no key, and with the mcp key",
        "GET <serveUrl>/api/documents/<doc> with the web key; POST <serveUrl>/mcp initialize with the web key"
       ]
      },
      "end_state": {
       "must_observe": [
        "web key → `404` `application/json` with `\"error\":\"not_found\"` (red/host-probe.json recorded `403` with `\"error\":\"forbidden\"`)",
        "no key → `401`; mcp key → `403`; web key on /api/documents/<doc> → `403`",
        "web key /mcp initialize → `200`",
        "document_assets count recorded (`0` on 2026-09-18)"
       ],
       "must_not_observe": [
        "web `403` after the deploy (the pre-deploy signature)",
        "an unkeyed `404` or `200`",
        "no RED probe to compare against"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-003-AC-4",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the deployed host, whose Postgres holds 0 document_assets rows WHEN the host probe requests /api/documents/<newest public document>/assets/<newest file_objects id> with the web key, with no key and with the mcp key, the web key on /api/documents/<id>, and POST /mcp initialize with the web key THEN web 404 not_found (the RED probe recorded 403 forbidden), no key 401, mcp 403, web on /api/documents/<id> 403, /mcp initialize 200"
  },
  {
   "id": "AC-5",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/deploy-live.test.ts",
   "test_function": "PLAT11-003 AC-5",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-5\"",
   "test_tier": "integration",
   "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the deploy regenerates or rewrites a key (a fingerprint that changed, so every Worker call 401s)",
      "a probe prints a raw key into a log or deploy.json (a count above 0)",
      "the count runs against an empty evidence set (0 files scanned proves nothing)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_after",
      "action": {
       "actor": "cli_user",
       "steps": [
        "compare red/host-probe.json and green/host-probe.json `storeKeyNames` and `keyFingerprints.web`",
        "tar the files under .tmp/PLAT11-003 and pipe them to a host probe that loads /Users/holocron/Projects/holocron/services/platform/config/secrets.yaml and prints only the file count and the number of occurrences of the HOLO_KEY_WEB and HOLO_KEY_MCP values"
       ]
      },
      "end_state": {
       "must_observe": [
        "identical `storeKeyNames` lists before and after, and the same `keyFingerprints.web` (4…4 form)",
        "scanned files at least `5` (deploy.json, both probes, apply and verify logs)",
        "key-value occurrences `0`"
       ],
       "must_not_observe": [
        "a changed web fingerprint",
        "an empty scanned-file set",
        "a raw key value in any evidence file"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-003-AC-5",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real holocron host over ssh: holocron-production container labels, a live deploy:verify subprocess, the deployed platform at https://holocron.tail011a51.ts.net:44111, read-only psql (database holocron); keys read on the host, fingerprints only",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the pre-deploy and post-deploy host probes WHEN the test compares the store's key names and web-key fingerprint before and after, and counts the web and mcp key values in every file under .tmp/PLAT11-003 on the host THEN the key-name list and web fingerprint are identical before and after, and the value count is 0 with fingerprints present"
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "deploy.json records previousRevision (equal to the pre-deploy label and to the previous image lock), previousReleaseTree, pure-forward 0, 0 migrations, an APPROVED security review and a RED probe captured before deployedAt.",
   "maps_to_ac": "AC-1",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The running label equals deploy.json sourceRevision, whose tree carries the PLAT11-002 route, and a live deploy:verify --portable --json prints ok true with 15 dimensions ok.",
   "maps_to_ac": "AC-2",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Live get_document on production returns the five new keys for a public document with shareUrl matching its token, and isPublic false with shareUrl null for a private one.",
   "maps_to_ac": "AC-3",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "On production the web key gets 404 not_found on the asset route (RED 403), no key 401, mcp 403, web on /api/documents/<id> 403, and /mcp initialize 200.",
   "maps_to_ac": "AC-4",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The store's key names and web fingerprint are unchanged across the deploy, and 0 key values occur in at least 5 evidence files.",
   "maps_to_ac": "AC-5",
   "verify": "env HOLO_DEPLOY_LIVE=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 AC-5\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Without HOLO_DEPLOY_LIVE the lane never reaches the host: under CI=true it registers only the passing closed-gate test, and elsewhere AC-1 to AC-5 fail with the named refusal; 0 ssh children either way.",
   "maps_to_ac": "AC-5",
   "verify": "env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/deploy-live.test.ts -t \"PLAT11-003 deploy-live gate\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT11-003",
  "commit_sha": "a890c55f0241bdd639ed5e7c985d5d231180d9cf",
  "done": "Landed the live deploy lane packages/platform/tests/integration/sprint-11/deploy-live.test.ts (5/5 green under HOLO_DEPLOY_LIVE=1, one passing closed-gate test under CI=true, five named refusals locally without the flag) and deployed the sprint-11 release SHA 00e7d5951e80439cff7ce985fdc9cf325a6de81b to the holocron host through the release-archive pipeline (git archive → release tree, stageExactRelease image sha256:0273b73a1dd758bcfaef02ba2ed381a673e4fb405ea6d3fa2be635cbc4d55266, deploy:apply from the packages-layout tree, deploy:verify --portable ok:true 15/15), with the RED host probe captured pre-deploy at 7d5982584 (.tmp/PLAT11-003/red/host-probe.json) and the full rollback target recorded in .tmp/PLAT11-003/deploy.json before apply; production now serves get_document with category/researchType/publishedAt/updatedAt/shareUrl, answers the web key 404 not_found on /api/documents/<id>/assets/<file> where it answered 403 forbidden, keeps every neighbouring gate, and rotated nothing (web fingerprint unchanged, 0 key-value occurrences across 23 evidence files); merged to main as 3f622d99db9e622101c8929ced68ddd578a46b39.",
  "deviations": [
    "stage.sh (.tmp/PLAT11-003/stage.sh) is not a byte-copy of the SHELL07-002 original: it exports PATH=/usr/local/bin:$PATH, sets BUILDKIT_PROGRESS=plain, and passes stageExactRelease a custom runner with 1GiB maxBuffer, because the default 1MiB bun spawnSync buffer killed the docker-build child (exit null) and the non-interactive ssh PATH could not find docker-credential-desktop.",
    "`bun install` was run inside the release tree before deploy:apply — the task's apply command shape assumes the tree can execute holo.ts, but a fresh git archive ships without node_modules (the previous release tree had one).",
    "The lane's deploy:verify subprocess (deploy-live.test.ts AC-2) prepends `export PATH=/usr/local/bin:$PATH` inside the ssh command, because the gate-step-57 shape presumes an interactive PATH that BatchMode ssh does not provide.",
    "CI=true combined with HOLO_DEPLOY_LIVE=1 is undefined by the contract and was resolved fail-closed (CI always registers only the closed-gate test), implemented as LIVE = flag && !CI at deploy-live.test.ts:42."
  ],
  "concerns": [
    ".tmp/PLAT11-003/green/host-probe.json is last-writer-wins: the lane re-runs the probe completely on every run (including -t filtered), so it cannot go partial the way SHELL07-002's artifact did, but reviewers should still end any evidence session with a full-lane run so full-lane.log is the final record.",
    "deploy.json's keyFingerprints were copied from the RED probe at preflight time and go stale if the store is ever rotated — the lane itself stays honest because AC-5 compares the live red/green probe fingerprints, not the file.",
    "Production gained a document during the task (1785 → 1786 documents; 66 public, 0 document_assets, 1155 file_objects), so newest-document picks can drift between probes — all red/green comparisons are shape-based and tolerate this, but any future per-document-id comparison would not.",
    "The PATH / bun-install / maxBuffer corrections live only in .tmp/PLAT11-003/stage.sh and this handoff — the next release-archive deploy will rediscover all three traps unless the recipe is written down (AGENTS.md § Deploy Policy still describes the stale services/-layout cherry-pick pipeline)."
  ],
  "findings": [
    "Non-interactive `ssh holocron` gets a PATH without /usr/local/bin, so bare `docker`, `docker-credential-desktop`, and `bun` are all unfindable — every BatchMode command must use absolute paths or export PATH first.",
    "stageExactRelease's defaultRunner (packages/platform/src/deploy/production-release.ts:262-269) has no maxBuffer headroom, so any non-cached docker build dies with `exit null` once BuildKit progress exceeds bun spawnSync's 1MiB default — SHELL07-002 only survived because its build was cache-only.",
    "A fresh release-archive tree needs `bun install` before any host-side `holo.ts` command runs; bun installs from package.json ranges, acceptable because node_modules there serves only the host-side CLI while the deployed image is self-contained.",
    "The subagent-git-guard blocks a `git commit` whose MESSAGE contains the word \"merge\" (\\bmerge\\b regex) — rewording \"sprint-11 merge SHA\" to \"release SHA\" was required to commit.",
    "The deployed MCP gateway's private get_document answer also carries a shareToken field name (and value server-side), so any future probe must keep sanitizing to key names only — the committed probe's leak guards refuse to print key values, share tokens, or long titles (.tmp/PLAT11-003/host-probe.mjs, leak-guard block at the end).",
    "Production still has zero document_assets rows and zero image/* file_objects, so the asset route's only observable behavior is its 403→404 delta — there is no byte-level subject for EDGE11-001's Worker figure verification until asset rows exist."
  ],
  "scope_impact": [
    {"target": "EDGE11-001", "found": "Its precondition is satisfied — .tmp/PLAT11-003/deploy.json exists with releaseTree=/Users/holocron/Projects/holocron/.tmp/releases/00e7d5951e80439cff7ce985fdc9cf325a6de81b/src and the device serves both the new fields and the route — but production holds 0 document_assets rows, so the Worker's asset fetch will always 404 not_found against any real production document today.", "change": "Prove the Worker's asset path with the 404 not_found shape (or seeded asset data in a nonprod environment), not with a live image byte, and read the device base from deploy.json's releaseTree/serveUrl rather than re-deriving it."},
    {"target": "GATE:sprint-11", "found": "Gate step 57's literal command `ssh holocron 'cd <releaseTree> && bun packages/platform/src/cli/holo.ts deploy:verify --portable --json'` exits 1 under BatchMode ssh because bun and docker are not on that PATH, and step 61's 'one of your own documents that you know contains images and that you have already shared' still does not exist in production (0 document_assets).", "change": "Run step 57 as `ssh holocron 'export PATH=/usr/local/bin:$PATH && cd /Users/holocron/Projects/holocron/.tmp/releases/00e7d5951e80439cff7ce985fdc9cf325a6de81b/src && /Users/holocron/.bun/bin/bun packages/platform/src/cli/holo.ts deploy:verify --portable --json'` and re-word step 61 to a document the operator actually has (the task file itself flagged this re-word as required)."},
    {"target": "ROADMAP", "found": "The AGENTS.md § Deploy Policy pipeline section is still the stale services/-layout cherry-pick recipe, and the release-archive recipe's three hard-won corrections (PATH export for /usr/local/bin, bun install in the fresh release tree, 1GiB-maxBuffer runner for stageExactRelease) exist only in .tmp/PLAT11-003/stage.sh.", "change": "Rewrite the deploy section to the proven release-archive pipeline including the three corrections, and optionally give production-release.ts's defaultRunner an explicit large maxBuffer so future stage.sh copies don't need a custom runner."}
  ],
  "feedback": [
    "The boundary contract's stage.sh reference is not executable as-is from a fresh archive on BatchMode ssh — bake the three corrections into the recipe text for the next deploy task.",
    "'main at dispatch' worked only because main happened not to move; name the exact SHA in the fixture (the dispatch context did, and that is what I shipped) so the deploy target never depends on timing.",
    "The AC-2 scenario ssh command omits the PATH export that deploy:verify needs under BatchMode — write the command shape with `export PATH=/usr/local/bin:$PATH` so the lane and gate step agree.",
    "AC-5's 'tar the files and pipe them to a host probe' under-specifies how the counter script reaches the host when stdin is occupied by the tarball; a hint that the counter goes over a separate `cat > /tmp/…` ssh call (as implemented) would save the next implementer the stdin puzzle.",
    "The four sprint_merge_sha git-plumbing checks were exactly runnable as written (route grep, rev-list counts, migration diff) and are the best part of the fixture — keep that pattern verbatim in future deploy tasks."
  ]
}
```
