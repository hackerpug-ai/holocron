# DOOR-024 — Measure a Mastra-on-Workers bundle and startup against the 10 MB and 1 second limits

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: C
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: e2ffdfa4718a7348ab4e61fcb2e9a62154aa710f

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The PRD lists the real Worker bundle size as an open prerequisite; risk 4 asks for the check from week one. **Why it matters.** The sprint that adds the chat agent needs to know whether Mastra fits beside the door or needs a separate `holocron-mastra` Worker. **Current.** No Mastra Worker has been bundled. **Desired.** A measured, dated answer.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: install into a scratch directory under the OS temp dir, never into the repository, so packages/archive/package.json and pnpm-lock.yaml stay clean
- MUST: install `@mastra/deployer-cloudflare` and the D1 store at the versions the platform pins (`@mastra/core` 1.50.1), build the smallest Worker that boots Mastra, and run `wrangler deploy --dry-run --outdir` for the gzipped size
- MUST: deploy the scratch Worker once under a throwaway name to prove it passes the 1 second global-scope startup check (a failure shows at deploy time), then delete it
- MUST: record sizes, startup result, dates and versions in docs/mastra-bundle-size.md and finish with one verdict line: `fits beside the door` or `needs its own holocron-mastra Worker`
- MUST: give the test a 10 minute timeout and name it with the token `DOOR-024-MASTRA-BUNDLE`
- NEVER: add Mastra code to the product bundle or to packages/archive/package.json in this sprint
- NEVER: leave the throwaway Worker deployed
- NEVER: print or commit a Cloudflare credential
- NEVER: edit packages/archive/src/**
- STRICTLY: only the script, the doc and the test file are written
- STRICTLY: the e2e proof uses the governed policy .spec/e2e-policy/archive-infra-surface.json: real wrangler subprocesses against the Cloudflare account and a product-named target (`@mastra/core`)

## SPECIFICATION

**Objective:** Measure whether a minimal Mastra Worker fits beside the door: its gzipped bundle against the 10 MB cap and its startup against the 1 second limit, then state the answer.

**Success state:** The evidence JSON holds the gzipped size and a startup result; docs/mastra-bundle-size.md names versions, date and a verdict line; the throwaway Worker is deleted; package.json and pnpm-lock.yaml are unchanged.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **clean_scratch** (cli): repo with packages/archive/package.json and pnpm-lock.yaml unchanged; no Worker with the throwaway name deployed
  - git diff --quiet on packages/archive/package.json and pnpm-lock.yaml

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The script measures a Mastra Worker's gzipped size and startup, deletes the throwaway and states a verdict

**GIVEN** clean_scratch
**WHEN** the test runs packages/archive/scripts/measure-mastra-bundle.mjs, which installs @mastra/deployer-cloudflare and the D1 store into an os.tmpdir() directory, builds the smallest Mastra Worker, runs a dry deploy for the gzipped size, deploys once under a throwaway name and deletes it
**THEN** the evidence JSON holds an integer gzip size above 1,000,000 bytes and a startup result, the doc names the pinned versions, the date and one verdict line, the throwaway Worker no longer exists, and package.json and the lockfile are unchanged

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts` |
| Test function | `DOOR-024-MASTRA-BUNDLE` |
| Tier | `e2e` |
| Verification service | `npm registry, wrangler dry-run bundler and a throwaway Worker deployed to the real Cloudflare account` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: npm registry, wrangler dry-run bundler and a throwaway Worker deployed to the real Cloudflare account
- **negative control** — would fail if:
  - the script reports a size without running wrangler deploy --dry-run
  - the script installs into the repository
  - the throwaway Worker is not deleted
  - the startup check is skipped
- **evidence**: file_artifact, stdout (capture required: True)
- **case 1** — start `clean_scratch` · actor: cli_user
  - step: run packages/archive/scripts/measure-mastra-bundle.mjs: install @mastra/deployer-cloudflare and the D1 store at the platform-pinned versions into an os.tmpdir() directory, build the minimal Mastra Worker, run wrangler deploy --dry-run --outdir, gzip the bundle, deploy once under a throwaway name, delete it
  - step: read packages/archive/docs/mastra-bundle-size.md and the evidence JSON
  - must_observe: evidence JSON gzipBytes is an integer above 1000000
  - must_observe: evidence JSON `startup.deployed` is `true`, or `startup.error` holds Cloudflare's startup-limit message text
  - must_observe: doc names @mastra/core 1.50.1, the wrangler version and the date
  - must_observe: doc ends with one verdict line: 'fits beside the door' or 'needs its own holocron-mastra Worker'
  - must_observe: `wrangler deployments list --name <throwaway>` exits with code 1 because it is deleted
  - must_observe: `git diff --stat` on packages/archive/package.json and pnpm-lock.yaml prints 0 lines
  - must_not_observe: gzipBytes of 0 or null
  - must_not_observe: @mastra packages in packages/archive/package.json
  - must_not_observe: the throwaway Worker still deployed

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The gzipped size in the evidence JSON is an integer above 1,000,000. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` |
| TC-2 | The startup result is a deployed true or Cloudflare's startup-limit message. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` |
| TC-3 | The doc ends with one of the two verdict lines. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` |
| TC-4 | wrangler deployments list for the throwaway name exits 1 after the run. | AC-1 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` |
| TC-5 | git diff on packages/archive/package.json and pnpm-lock.yaml prints 0 lines. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` |

## READING LIST (canonical pattern first)

- `.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md` :1-57 - risk 4: Mastra bundle vs 10 MB
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/06-external-dependencies.md` :1-51 - Mastra
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :1-138 - Still open before implementation or cutover
- `packages/web/package.json` :1-110 - wrangler range in use
- `packages/platform/package.json` :1-80 - the pinned @mastra versions
- `.spec/e2e-policy/archive-infra-surface.json` :whole file - the governed surface policy this e2e proof satisfies

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/scripts/measure-mastra-bundle.mjs (NEW)
- packages/archive/docs/mastra-bundle-size.md (NEW)
- packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/**
- packages/archive/package.json
- pnpm-lock.yaml
- packages/platform/**
- packages/web/**

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **provide**: measured compressed size and deploy-time startup result of a minimal Mastra Worker at the pinned versions, with the date
- **provide**: a stated answer: Mastra fits beside the door, or needs its own `holocron-mastra` Worker
- **consume**: archive package and its wrangler pin (DOOR-002)
- **boundary_contract**: no Mastra code enters the product bundle in this sprint
- **boundary_contract**: the measurement installs into a scratch directory outside the repository, so packages/archive/package.json and pnpm-lock.yaml stay clean
- **boundary_contract**: the scratch Worker is deployed under a throwaway name and deleted after the run

## DESIGN / CODE PATTERN

- ORDER: write the test (RED: the script does not exist), write the script, run, write the doc.
- The throwaway name is `holocron-mastra-measure-<timestamp>` so a leftover is recognisable.

**Pattern:** A script that does the real install, build, dry deploy and throwaway deploy in a temp directory; the test runs it and reads back real Cloudflare state.

**Pattern source:** packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs (real wrangler subprocess lane)

**Anti-pattern:** estimating the size from package sizes; installing into the repository; leaving the throwaway deployed.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture RED under `.tmp/DOOR-024/cycle-1/red/`, then the script, then the doc. The test runs through packages/archive/vitest.config.ts (DOOR-016).

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE` | 1 test passes, 0 fail |
| scope | `git diff --stat -- packages/archive/package.json pnpm-lock.yaml` | 0 lines |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/scripts/measure-mastra-bundle.mjs packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: cloudflare-workers-planner asked for the bundle check in the first archive sprint; it owns the Worker size and startup limits.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-024/cycle-N/
- the evidence JSON kept under .tmp/DOOR-024/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- the size comes from a real dry deploy, not an estimate
- the throwaway Worker is gone and nothing was installed into the repository
- the doc states versions, date, numbers and one verdict line
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-002, DOOR-016
- Blocks: none

## CODING STANDARDS

- AGENTS.md Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: cockpit-chat-agent-deployable-on-workers.
- DARK: A one-time measurement; no product surface shows it. It closes the bundle half of the PRD's open size-limit prerequisite before any Mastra code is planned into the Worker.
- FUSION F4: runs through DOOR-016's packages/archive/vitest.config.ts; DOOR-016 is in depends_on.
- Credential note: the throwaway deploy needs the operator's Cloudflare login with Workers scope.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-024",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "clean_scratch": {
   "description": "repo with packages/archive/package.json and pnpm-lock.yaml unchanged; no Worker with the throwaway name deployed",
   "seed_method": "cli",
   "records": [
    "git diff --quiet on packages/archive/package.json and pnpm-lock.yaml"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN clean_scratch WHEN the test runs packages/archive/scripts/measure-mastra-bundle.mjs, which installs @mastra/deployer-cloudflare and the D1 store into an os.tmpdir() directory, builds the smallest Mastra Worker, runs a dry deploy for the gzipped size, deploys once under a throwaway name and deletes it THEN the evidence JSON holds an integer gzip size above 1,000,000 bytes and a startup result, the doc names the pinned versions, the date and one verdict line, the throwaway Worker no longer exists, and package.json and the lockfile are unchanged",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts",
   "test_function": "DOOR-024-MASTRA-BUNDLE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE",
   "test_tier": "e2e",
   "verification_service": "npm registry, wrangler dry-run bundler and a throwaway Worker deployed to the real Cloudflare account",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "npm registry, wrangler dry-run bundler and a throwaway Worker deployed to the real Cloudflare account",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the script reports a size without running wrangler deploy --dry-run",
      "the script installs into the repository",
      "the throwaway Worker is not deleted",
      "the startup check is skipped"
     ]
    },
    "evidence": {
     "forms": [
      "file_artifact",
      "stdout"
     ],
     "examples": [
      "mastra-bundle.json"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "clean_scratch",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run packages/archive/scripts/measure-mastra-bundle.mjs: install @mastra/deployer-cloudflare and the D1 store at the platform-pinned versions into an os.tmpdir() directory, build the minimal Mastra Worker, run wrangler deploy --dry-run --outdir, gzip the bundle, deploy once under a throwaway name, delete it",
        "read packages/archive/docs/mastra-bundle-size.md and the evidence JSON"
       ]
      },
      "end_state": {
       "must_observe": [
        "evidence JSON gzipBytes is an integer above 1000000",
        "evidence JSON `startup.deployed` is `true`, or `startup.error` holds Cloudflare's startup-limit message text",
        "doc names @mastra/core 1.50.1, the wrangler version and the date",
        "doc ends with one verdict line: 'fits beside the door' or 'needs its own holocron-mastra Worker'",
        "`wrangler deployments list --name <throwaway>` exits with code 1 because it is deleted",
        "`git diff --stat` on packages/archive/package.json and pnpm-lock.yaml prints 0 lines"
       ],
       "must_not_observe": [
        "gzipBytes of 0 or null",
        "@mastra packages in packages/archive/package.json",
        "the throwaway Worker still deployed"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The gzipped size in the evidence JSON is an integer above 1,000,000.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The startup result is a deployed true or Cloudflare's startup-limit message.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The doc ends with one of the two verdict lines.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "wrangler deployments list for the throwaway name exits 1 after the run.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "git diff on packages/archive/package.json and pnpm-lock.yaml prints 0 lines.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/scripts/measure-mastra-bundle.mjs",
   "packages/archive/docs/mastra-bundle-size.md",
   "packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-024",
  "commit_sha": "e2ffdfa4718a7348ab4e61fcb2e9a62154aa710f",
  "done": "DOOR-024 now measures a minimal Mastra Worker against both limits with real tooling. packages/archive/scripts/measure-mastra-bundle.mjs installs @mastra/core 1.50.1, @mastra/deployer-cloudflare 1.2.6 and @mastra/cloudflare-d1 1.1.1 from the npm registry into an os.tmpdir() scratch directory, writes the smallest Worker that boots Mastra (one Agent on one module-scope Mastra instance plus a per-request D1Store on the DB binding), reads the gzipped size from the pinned wrangler 4.127.1's own `deploy --dry-run --outdir`, deploys once under holocron-mastra-measure-<timestamp>, records Cloudflare's own Worker Startup Time, deletes the Worker, and reads the account back with `wrangler deployments list` (exit 1, code 10007). Measured 2026-11-02: 1,618,530 bytes gzipped (wrangler reported 1,634,816; uncompressed 10,041,139) against the 10 MiB cap, and 240-480 ms startup across four real deploys against the 1 s limit. packages/archive/docs/mastra-bundle-size.md records the versions, date, both figures and ends with the verdict line 'fits beside the door'. The e2e proof runs the script, reads the evidence JSON at .tmp/DOOR-024/mastra-bundle.json and the doc, re-checks the throwaway is gone independently, and asserts packages/archive/package.json and pnpm-lock.yaml are untouched and free of @mastra packages. RED (script absent, test fails with MODULE_NOT_FOUND) and GREEN are captured under the run evidence directory; biome and root typecheck pass; nothing was installed into the repository and packages/archive/src was not touched.",
  "deviations": [],
  "concerns": [
    "Startup is not a single stable number: four real deploys measured 240, 253, 340 and 480 ms (all well under 1 s). The doc states the range rather than one figure, so a reviewer re-running the script will see a different ms value than the one quoted; only the size figures reproduce to within a few bytes.",
    "`--legacy-peer-deps` is required for the scratch install because @mastra/deployer-cloudflare's optional wrangler peer drags a @cloudflare/workers-types major that conflicts with its own transitive copy; the four measured packages are still pinned exactly and the resolved versions are read back from node_modules into the evidence.",
    "Re-running the script or the test rewrites .tmp/DOOR-024/mastra-bundle.json but never the committed doc, so evidence captured later can differ by a few bytes/ms from the doc's quoted runs; the doc names which runs produced its figures."
  ],
  "findings": [
    "@mastra/cloudflare-d1 1.2.0 and later import validateStorageMetadataFilter from @mastra/core/storage, which core 1.50.1 does not export, so the D1 store must stay at 1.1.1 until core moves past 1.54 — worth knowing before any Mastra-on-Workers upgrade.",
    "A minimal Mastra Worker (core + one agent + D1 store + zod, nodejs_compat) bundles to 1.54 MiB gzipped — about 15% of the 10 MiB Paid cap, leaving ~8.8 MiB for the door, the MCP SDK and further Mastra surface; booting it at module scope costs 240-480 ms of the 1 s startup budget."
  ],
  "scope_impact": [
    {
      "target": "DOOR-024",
      "found": "No Mastra Worker had ever been bundled; the PRD left the real compressed size open (risk 4) and nothing measured the global-scope startup + limit.",
      "change": "Added packages/archive/scripts/measure-mastra-bundle.mjs (real registry install in os.tmpdir(), wrangler dry-run bundle, gzip of the uploaded files, one throwaway deploy for the startup figure, guaranteed delete), packages/archive/docs/mastra-bundle-size.md (versions, date, 1,618,530 bytes gzip vs 10 MiB, 240-480 ms startup vs 1 s, verdict 'fits beside the door'), and packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts (600s case named DOOR-024-MASTRA-BUNDLE that runs the script and reads back evidence, doc and Cloudflare state)."
    }
  ],
  "feedback": [
    "The pre-commit hook prints a repo-wide 'test-only production dependencies' warning naming drizzle-kit and eventsource; it is unrelated to this change and does not block the commit, but it makes every commit log noisy."
  ]
}
```
