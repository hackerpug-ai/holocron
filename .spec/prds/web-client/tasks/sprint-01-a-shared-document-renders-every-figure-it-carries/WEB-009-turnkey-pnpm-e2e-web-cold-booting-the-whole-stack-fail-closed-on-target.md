# Task WEB-009: Turnkey `pnpm e2e:web` cold-booting the whole stack, fail-closed on target
> Status: ✅ Completed
> Completed: 2026-09-02T17:54:12Z

## What this does

Local and CI cold runs seed 17 documents and 3 assets, execute the full real-browser suite with zero failed and skipped, diagnose wrong targets and stopped origin before tests, retain artifacts, and leave operator processes untouched.

## Why

Provide one fail-closed repository-root E2E command that cold-boots every web service above Postgres, proves the target identity, executes Playwright, and cleans only its own processes.

## How to verify

`pnpm e2e:web`

## Scope

- package.json
- pnpm-lock.yaml
- scripts/e2e-web.mjs
- scripts/lib/e2e-web/**
- packages/web/package.json
- packages/web/playwright.config.ts
- packages/web/scripts/assert-worker-target.mjs
- packages/web/e2e/fixtures/reference-flow.ts
- .github/workflows/e2e-web.yml

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P0
> Points: 8
> Wave: C
> Task type: implementation
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm e2e:web`
- **Typecheck:** `pnpm --filter @holocron/web run typecheck`
- **Lint:** `pnpm --filter @holocron/web run lint`

## Outcome

Local and CI cold runs seed 17 documents and 3 assets, execute the full real-browser suite with zero failed and skipped, diagnose wrong targets and stopped origin before tests, retain artifacts, and leave operator processes untouched.

## Critical constraints

- Cold-boot real Hono and a built vinext Worker from the repository root while real Postgres is already available.
- Seed through the real repository entrypoint and run the same root command locally and in CI.
- Own and terminate only child processes started by the harness on every terminal path.
- Never start next dev or next start.
- Never accept a merely reachable static target as the Worker.
- Never mock Postgres, Hono, Worker responses, browser traffic, readiness, or process cleanup.
- Never use continue-on-error, skipped specifications, or fake-success echo commands.
- Wrong targets fail in under 10 seconds and run 0 specs.
- Origin failure diagnostics name the service, URL, logs, and remedy.
- Exactly the same pnpm e2e:web entrypoint runs locally and in CI.

## Done when

- [ ] AC-1: then it seeds the real database, starts real Hono and the built vinext Worker, runs both browser projects with `0 failed` and `0 skipped`, and cleans its services.
- [ ] AC-2: then it exits non-zero within `10 seconds`, prints `not a Next-on-Workers build`, and executes exactly `0 specs`.
- [ ] AC-3: then the harness exits non-zero before specs and names the unreachable service, URL, log path, and exact start remedy without a JavaScript stack trace.
- [ ] AC-4: then each path removes only the owned descendants, preserves Postgres and the sentinel, and keeps service logs.
- [ ] AC-5: then it installs dependencies and both browsers, invokes the same `pnpm e2e:web`, uploads failure artifacts, and cannot continue after a failed gate.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Provide one fail-closed repository-root E2E command that cold-boots every web service above Postgres, proves the target identity, executes Playwright, and cleans only its own processes.

**Success state:** Local and CI cold runs seed 17 documents and 3 assets, execute the full real-browser suite with zero failed and skipped, diagnose wrong targets and stopped origin before tests, retain artifacts, and leave operator processes untouched.

## Acceptance criteria

### AC-1: One root command cold-boots the real stack [PRIMARY]

- **GIVEN:** Given a clean checkout with only real Postgres running,
- **WHEN:** when `pnpm e2e:web` runs from the repository root,
- **THEN:** then it seeds the real database, starts real Hono and the built vinext Worker, runs both browser projects with `0 failed` and `0 skipped`, and cleans its services.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** root cold-boot harness
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm e2e:web`

#### Scenario contract

```json
{
  "id": "SC-WEB-009-1",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "root cold-boot harness",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the seed command is replaced by a stubbed success report",
      "the Hono origin is disconnected",
      "the Worker is replaced by static HTML"
    ]
  },
  "evidence": {
    "artifact_type": "stdout"
  },
  "cases": [
    {
      "start_ref": "cold_stack",
      "action": {
        "actor": "test operator",
        "steps": [
          "Run pnpm e2e:web from the repository root with no Hono or Worker process started by hand.",
          "Wait for deterministic service readiness checks.",
          "Allow the harness to seed and execute the full Playwright suite."
        ]
      },
      "end_state": {
        "must_observe": [
          "The seed report contains `documents=17` and `document_assets=3`.",
          "The Playwright summary contains `0 failed` and `0 skipped`.",
          "The harness exits with code `0` after both real services stop."
        ],
        "must_not_observe": [
          "No empty suite (`0 tests`) is accepted.",
          "No pre-existing Hono or Worker process is required."
        ]
      }
    }
  ]
}
```

### AC-2: Reachable wrong target fails closed [PRIMARY]

- **GIVEN:** Given a reachable plain static server at the requested base URL,
- **WHEN:** when the harness target preflight runs,
- **THEN:** then it exits non-zero within `10 seconds`, prints `not a Next-on-Workers build`, and executes exactly `0 specs`.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** target identity preflight
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web run e2e:target-negative`

#### Scenario contract

```json
{
  "id": "SC-WEB-009-2",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "target identity preflight",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the identity check is removed",
      "the static target is accepted through a stubbed health response",
      "the preflight disconnects from the supplied E2E_BASE_URL"
    ]
  },
  "evidence": {
    "artifact_type": "stdout"
  },
  "cases": [
    {
      "start_ref": "wrong_static_target",
      "action": {
        "actor": "test operator",
        "steps": [
          "Start python3 -m http.server on port 9999.",
          "Set E2E_BASE_URL to http://127.0.0.1:9999.",
          "Invoke the root e2e harness and measure elapsed time."
        ]
      },
      "end_state": {
        "must_observe": [
          "The harness exits non-zero in less than `10 seconds`.",
          "stdout or stderr contains `not a Next-on-Workers build`.",
          "The Playwright execution count is exactly `0 specs`."
        ],
        "must_not_observe": [
          "No success exit code `0` is accepted.",
          "No empty generic stack trace replaces the named target error."
        ]
      }
    }
  ]
}
```

### AC-3: Stopped origin fails with named remedy [PRIMARY]

- **GIVEN:** Given a built Worker configuration whose real Hono origin is stopped,
- **WHEN:** when the origin preflight runs,
- **THEN:** then the harness exits non-zero before specs and names the unreachable service, URL, log path, and exact start remedy without a JavaScript stack trace.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** origin readiness preflight
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web run e2e:origin-negative`

#### Scenario contract

```json
{
  "id": "SC-WEB-009-3",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "origin readiness preflight",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "origin readiness is mocked as healthy",
      "the origin check is omitted",
      "the diagnostic is replaced by a static generic error"
    ]
  },
  "evidence": {
    "artifact_type": "stdout"
  },
  "cases": [
    {
      "start_ref": "stopped_origin",
      "action": {
        "actor": "test operator",
        "steps": [
          "Ensure no process listens on the configured Hono origin port.",
          "Invoke the origin-negative harness command.",
          "Capture the preflight diagnostic and spec count."
        ]
      },
      "end_state": {
        "must_observe": [
          "The diagnostic names service `Hono origin` and URL `http://127.0.0.1:4111`.",
          "The diagnostic includes `log path` and one exact `start command` remedy.",
          "The Playwright execution count is `0 specs` and the exit code is non-zero."
        ],
        "must_not_observe": [
          "No empty error message is accepted.",
          "No raw JavaScript stack trace is the primary diagnostic."
        ]
      }
    }
  ]
}
```

### AC-4: Cleanup owns only harness descendants [PRIMARY]

- **GIVEN:** Given harness-owned Hono and Worker descendants, real Postgres, and an unrelated sentinel process,
- **WHEN:** when the run succeeds, fails, receives SIGINT, or receives SIGTERM,
- **THEN:** then each path removes only the owned descendants, preserves Postgres and the sentinel, and keeps service logs.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** process lifecycle harness
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web run e2e:lifecycle-negative`

#### Scenario contract

```json
{
  "id": "SC-WEB-009-4",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "process lifecycle harness",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "cleanup is replaced by a no-op stub",
      "signal handling is omitted",
      "process ownership checks are disconnected from real PIDs"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact"
  },
  "cases": [
    {
      "start_ref": "owned_process_tree",
      "action": {
        "actor": "test operator",
        "steps": [
          "Exercise success and forced failure lifecycle paths.",
          "Exercise SIGINT and SIGTERM against the harness parent.",
          "Inspect owned PIDs, sentinel PID, Postgres PID, and retained log files after each path."
        ]
      },
      "end_state": {
        "must_observe": [
          "After each of `4 lifecycle paths`, owned descendant count is `0`.",
          "The unrelated sentinel PID remains alive with status `running`.",
          "Exactly `1` Postgres PID remains alive and exactly `2` service log files are non-empty."
        ],
        "must_not_observe": [
          "No empty PID inventory or `0-byte` log file is accepted.",
          "No unrelated sentinel or Postgres process is terminated."
        ]
      }
    }
  ]
}
```

### AC-5: CI repeats the same cold path [PRIMARY]

- **GIVEN:** Given a cold CI checkout with no dependency cache or browser binaries,
- **WHEN:** when the e2e-web workflow provisions real Postgres and runs,
- **THEN:** then it installs dependencies and both browsers, invokes the same `pnpm e2e:web`, uploads failure artifacts, and cannot continue after a failed gate.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** GitHub Actions e2e-web job
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm exec actionlint .github/workflows/e2e-web.yml && pnpm e2e:web`

#### Scenario contract

```json
{
  "id": "SC-WEB-009-5",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "GitHub Actions e2e-web job",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the workflow replaces Postgres with a stub service",
      "browser installation is omitted",
      "the root command is replaced by a static success echo"
    ]
  },
  "evidence": {
    "artifact_type": "event_log"
  },
  "cases": [
    {
      "start_ref": "ci_cold_checkout",
      "action": {
        "actor": "test operator",
        "steps": [
          "Dispatch the e2e-web workflow from a clean checkout.",
          "Observe dependency and Chromium/WebKit installation.",
          "Observe the root e2e command and artifact upload behavior."
        ]
      },
      "end_state": {
        "must_observe": [
          "The workflow runs command `pnpm e2e:web` exactly once.",
          "The job provisions `1 real Postgres service` and installs `2 browsers`.",
          "A successful job reports `0 failed` and `0 skipped`; a failed job uploads the Playwright artifact directory."
        ],
        "must_not_observe": [
          "No empty browser matrix (`0 browsers`) is accepted.",
          "No `continue-on-error: true` masks a failed step."
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | From a clean checkout with only Postgres running, the root command seeds 17 documents and 3 assets, runs both real browsers, reports zero failed and skipped, and cleans owned services. | `pnpm e2e:web` |
| TC-2 | AC-2 | A reachable Python static server is rejected as not a Next-on-Workers build in under ten seconds before any specification runs. | `pnpm --filter @holocron/web run e2e:target-negative` |
| TC-3 | AC-3 | A stopped Hono origin is rejected before specifications with the named URL, log path, and start remedy and without a raw stack trace. | `pnpm --filter @holocron/web run e2e:origin-negative` |
| TC-4 | AC-4 | Success, failure, SIGINT, and SIGTERM each remove every owned descendant while preserving Postgres, the unrelated sentinel, and service logs. | `pnpm --filter @holocron/web run e2e:lifecycle-negative` |
| TC-5 | AC-5 | The cold CI job provisions real Postgres, installs both browsers, invokes pnpm e2e:web, uploads failure artifacts, and has no continue-on-error bypass. | `pnpm exec actionlint .github/workflows/e2e-web.yml` |

## Reading list

1. package.json [PRIMARY PATTERN]
2. packages/web/package.json
3. packages/web/next.config.ts
4. packages/platform/src/index.ts
5. .spec/prds/web-client/e2e-testing.md
6. .spec/prds/web-client/architecture.md
7. .spec/prds/web-client/ROADMAP.md
8. .spec/prds/web-client/designs/concepts/Public Reader.dc.html
9. .spec/prds/web-client/designs/RESTYLE-MAP.md
10. .spec/prds/web-client/designs/COMPONENT-GAPS.md

## Guardrails

### WRITE-ALLOWED

- package.json
- pnpm-lock.yaml
- scripts/e2e-web.mjs
- scripts/lib/e2e-web/**
- packages/web/package.json
- packages/web/playwright.config.ts
- packages/web/scripts/assert-worker-target.mjs
- packages/web/e2e/fixtures/reference-flow.ts
- .github/workflows/e2e-web.yml

### WRITE-PROHIBITED

- packages/web/app/**
- packages/web/components/**
- packages/platform/src/**
- packages/platform/migrations/**
- packages/docs-reader/**
- .spec/**
- **/*.snap

## Code pattern and design

### References

- .spec/prds/web-client/designs/concepts/Public Reader.dc.html
- .spec/prds/web-client/designs/RESTYLE-MAP.md
- .spec/prds/web-client/designs/COMPONENT-GAPS.md

### Pattern

The harness treats the public reader as one externally observable system and reports service-specific readiness failures before browser execution.

**Pattern source:** .spec/prds/web-client/e2e-testing.md#one-command

### Interaction notes

- None.

**Anti-pattern:** Do not leak orchestration into App Router production code or accept a successful TCP connection as proof of Worker identity.

## Agent instructions

For each acceptance criterion:

1. **RED:** Write the smallest real test for the criterion, run its exact verify command, and preserve the failing output.
2. **GREEN:** Implement only enough production behavior to make that test pass against the named real service.
3. **REFACTOR:** Keep the criterion green while removing duplication or clarifying the touched code.
4. Commit the validated task on the assigned branch. Never merge, push to trunk, remove worktrees, skip hooks, or report stubbed behavior as complete.

## Orchestrator verification protocol

1. Verify recorded RED evidence fails for the intended missing behavior.
2. Re-run each AC and TC verify command independently.
3. Run the Evidence Gates and reject skipped, mocked, empty, static-shell, or disconnected-service proof.
4. Compare `git diff --name-only` with WRITE-ALLOWED.
5. Validate the embedded REQUIREMENT-CONTRACT and scenario evidence before review.

## Agent assignment

- **Implementer:** `nextjs-implementer`
- **Planner provenance:** `nextjs-planner`
- **Rationale:** This task owns the Next.js web E2E lifecycle, Worker identity preflight, and real browser handoff from one repository-root command.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm e2e:web`
- **AC-2:** `pnpm --filter @holocron/web run e2e:target-negative`
- **AC-3:** `pnpm --filter @holocron/web run e2e:origin-negative`
- **AC-4:** `pnpm --filter @holocron/web run e2e:lifecycle-negative`
- **AC-5:** `pnpm exec actionlint .github/workflows/e2e-web.yml && pnpm e2e:web`
- **VG-1:** `pnpm install --frozen-lockfile` — Command exits 0 and proves its named real-service path.
- **VG-2:** `pnpm --filter @holocron/web exec playwright install chromium webkit` — Command exits 0 and proves its named real-service path.
- **VG-3:** `pnpm --filter @holocron/web run typecheck` — Command exits 0 and proves its named real-service path.
- **VG-4:** `pnpm --filter @holocron/web run lint` — Command exits 0 and proves its named real-service path.
- **VG-5:** `pnpm --filter @holocron/web run e2e:target-negative` — Command exits 0 and proves its named real-service path.
- **VG-6:** `pnpm --filter @holocron/web run e2e:origin-negative` — Command exits 0 and proves its named real-service path.
- **VG-7:** `pnpm --filter @holocron/web run e2e:lifecycle-negative` — Command exits 0 and proves its named real-service path.
- **VG-8:** `pnpm exec actionlint .github/workflows/e2e-web.yml` — Command exits 0 and proves its named real-service path.
- **VG-9:** `pnpm e2e:web` — Command exits 0 and proves its named real-service path.
- **VG-10:** `rg -n "page\.route|routeFromHAR|mock|stub|skip\(|test\.skip|describe\.skip|continue-on-error|next dev|next start" scripts/e2e-web.mjs scripts/lib/e2e-web packages/web/e2e packages/web/playwright.config.ts .github/workflows/e2e-web.yml` — The scan returns no prohibited harness or CI bypass pattern.

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- PLAT-001
- PLAT-002
- PLAT-003
- WEB-001
- WEB-002
- WEB-003
- WEB-004
- WEB-005
- WEB-006
- WEB-007
- WEB-008
- DESIGN-002
- DESIGN-004

### Blocks

- WEB-010

## Notes

### PRD references

- .spec/prds/web-client/ROADMAP.md#sprint-1
- .spec/prds/web-client/e2e-testing.md#one-command
- .spec/prds/web-client/e2e-testing.md#fail-closed-target
- .spec/prds/web-client/architecture.md#cloudflare-worker

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02
- CAP-AUTH-05

### Split check

```json
{
  "required": true,
  "decision": "keep_unsplit",
  "rationale": "The 8-point estimate remains one atomic orchestration contract because boot, target validation, lifecycle cleanup, and CI parity share the same process owner and failure semantics."
}
```

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-009",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "cold_stack": {
      "seed_method": "cli",
      "description": "With only real Postgres running, invoke the root harness to seed the database, start real Hono, build and start the vinext Worker, and then execute Playwright.",
      "records": [
        "real Postgres database selected by DATABASE_URL",
        "17 seeded documents",
        "3 seeded document_assets",
        "real Hono origin on 127.0.0.1:4111",
        "real built vinext Worker on 127.0.0.1:8788"
      ]
    },
    "wrong_static_target": {
      "seed_method": "cli",
      "description": "Start python3 -m http.server on 127.0.0.1:9999 and point E2E_BASE_URL at that reachable non-Worker target.",
      "records": [
        "one reachable plain static HTTP server",
        "E2E_BASE_URL=http://127.0.0.1:9999"
      ]
    },
    "stopped_origin": {
      "seed_method": "cli",
      "description": "Build the Worker target but leave the configured Hono origin port closed before the harness preflight.",
      "records": [
        "one built vinext Worker",
        "origin URL http://127.0.0.1:4111",
        "closed Hono listener"
      ]
    },
    "owned_process_tree": {
      "seed_method": "cli",
      "description": "Launch the harness-owned Hono and Worker descendants alongside an unrelated sentinel process and the operator-owned Postgres service.",
      "records": [
        "owned Hono PID",
        "owned Worker PID",
        "unrelated sentinel PID",
        "operator-owned Postgres PID",
        "per-service log paths"
      ]
    },
    "ci_cold_checkout": {
      "seed_method": "cli",
      "description": "Run the e2e-web workflow from a clean checkout without dependency caches or browser binaries, provisioning real Postgres before the root command.",
      "records": [
        "clean repository checkout",
        "empty dependency cache",
        "no Playwright browsers",
        "real CI Postgres service"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given a clean checkout with only real Postgres running, when `pnpm e2e:web` runs from the repository root, then it seeds the real database, starts real Hono and the built vinext Worker, runs both browser projects with `0 failed` and `0 skipped`, and cleans its services.",
      "verify": "pnpm e2e:web",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-009-1",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "root cold-boot harness",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the seed command is replaced by a stubbed success report",
            "the Hono origin is disconnected",
            "the Worker is replaced by static HTML"
          ]
        },
        "evidence": {
          "artifact_type": "stdout"
        },
        "cases": [
          {
            "start_ref": "cold_stack",
            "action": {
              "actor": "test operator",
              "steps": [
                "Run pnpm e2e:web from the repository root with no Hono or Worker process started by hand.",
                "Wait for deterministic service readiness checks.",
                "Allow the harness to seed and execute the full Playwright suite."
              ]
            },
            "end_state": {
              "must_observe": [
                "The seed report contains `documents=17` and `document_assets=3`.",
                "The Playwright summary contains `0 failed` and `0 skipped`.",
                "The harness exits with code `0` after both real services stop."
              ],
              "must_not_observe": [
                "No empty suite (`0 tests`) is accepted.",
                "No pre-existing Hono or Worker process is required."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given a reachable plain static server at the requested base URL, when the harness target preflight runs, then it exits non-zero within `10 seconds`, prints `not a Next-on-Workers build`, and executes exactly `0 specs`.",
      "verify": "pnpm --filter @holocron/web run e2e:target-negative",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-009-2",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "target identity preflight",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the identity check is removed",
            "the static target is accepted through a stubbed health response",
            "the preflight disconnects from the supplied E2E_BASE_URL"
          ]
        },
        "evidence": {
          "artifact_type": "stdout"
        },
        "cases": [
          {
            "start_ref": "wrong_static_target",
            "action": {
              "actor": "test operator",
              "steps": [
                "Start python3 -m http.server on port 9999.",
                "Set E2E_BASE_URL to http://127.0.0.1:9999.",
                "Invoke the root e2e harness and measure elapsed time."
              ]
            },
            "end_state": {
              "must_observe": [
                "The harness exits non-zero in less than `10 seconds`.",
                "stdout or stderr contains `not a Next-on-Workers build`.",
                "The Playwright execution count is exactly `0 specs`."
              ],
              "must_not_observe": [
                "No success exit code `0` is accepted.",
                "No empty generic stack trace replaces the named target error."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given a built Worker configuration whose real Hono origin is stopped, when the origin preflight runs, then the harness exits non-zero before specs and names the unreachable service, URL, log path, and exact start remedy without a JavaScript stack trace.",
      "verify": "pnpm --filter @holocron/web run e2e:origin-negative",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-009-3",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "origin readiness preflight",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "origin readiness is mocked as healthy",
            "the origin check is omitted",
            "the diagnostic is replaced by a static generic error"
          ]
        },
        "evidence": {
          "artifact_type": "stdout"
        },
        "cases": [
          {
            "start_ref": "stopped_origin",
            "action": {
              "actor": "test operator",
              "steps": [
                "Ensure no process listens on the configured Hono origin port.",
                "Invoke the origin-negative harness command.",
                "Capture the preflight diagnostic and spec count."
              ]
            },
            "end_state": {
              "must_observe": [
                "The diagnostic names service `Hono origin` and URL `http://127.0.0.1:4111`.",
                "The diagnostic includes `log path` and one exact `start command` remedy.",
                "The Playwright execution count is `0 specs` and the exit code is non-zero."
              ],
              "must_not_observe": [
                "No empty error message is accepted.",
                "No raw JavaScript stack trace is the primary diagnostic."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given harness-owned Hono and Worker descendants, real Postgres, and an unrelated sentinel process, when the run succeeds, fails, receives SIGINT, or receives SIGTERM, then each path removes only the owned descendants, preserves Postgres and the sentinel, and keeps service logs.",
      "verify": "pnpm --filter @holocron/web run e2e:lifecycle-negative",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-009-4",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "process lifecycle harness",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "cleanup is replaced by a no-op stub",
            "signal handling is omitted",
            "process ownership checks are disconnected from real PIDs"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact"
        },
        "cases": [
          {
            "start_ref": "owned_process_tree",
            "action": {
              "actor": "test operator",
              "steps": [
                "Exercise success and forced failure lifecycle paths.",
                "Exercise SIGINT and SIGTERM against the harness parent.",
                "Inspect owned PIDs, sentinel PID, Postgres PID, and retained log files after each path."
              ]
            },
            "end_state": {
              "must_observe": [
                "After each of `4 lifecycle paths`, owned descendant count is `0`.",
                "The unrelated sentinel PID remains alive with status `running`.",
                "Exactly `1` Postgres PID remains alive and exactly `2` service log files are non-empty."
              ],
              "must_not_observe": [
                "No empty PID inventory or `0-byte` log file is accepted.",
                "No unrelated sentinel or Postgres process is terminated."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given a cold CI checkout with no dependency cache or browser binaries, when the e2e-web workflow provisions real Postgres and runs, then it installs dependencies and both browsers, invokes the same `pnpm e2e:web`, uploads failure artifacts, and cannot continue after a failed gate.",
      "verify": "pnpm exec actionlint .github/workflows/e2e-web.yml && pnpm e2e:web",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-009-5",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "GitHub Actions e2e-web job",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the workflow replaces Postgres with a stub service",
            "browser installation is omitted",
            "the root command is replaced by a static success echo"
          ]
        },
        "evidence": {
          "artifact_type": "event_log"
        },
        "cases": [
          {
            "start_ref": "ci_cold_checkout",
            "action": {
              "actor": "test operator",
              "steps": [
                "Dispatch the e2e-web workflow from a clean checkout.",
                "Observe dependency and Chromium/WebKit installation.",
                "Observe the root e2e command and artifact upload behavior."
              ]
            },
            "end_state": {
              "must_observe": [
                "The workflow runs command `pnpm e2e:web` exactly once.",
                "The job provisions `1 real Postgres service` and installs `2 browsers`.",
                "A successful job reports `0 failed` and `0 skipped`; a failed job uploads the Playwright artifact directory."
              ],
              "must_not_observe": [
                "No empty browser matrix (`0 browsers`) is accepted.",
                "No `continue-on-error: true` masks a failed step."
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "From a clean checkout with only Postgres running, the root command seeds 17 documents and 3 assets, runs both real browsers, reports zero failed and skipped, and cleans owned services.",
      "verify": "pnpm e2e:web",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "A reachable Python static server is rejected as not a Next-on-Workers build in under ten seconds before any specification runs.",
      "verify": "pnpm --filter @holocron/web run e2e:target-negative",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "A stopped Hono origin is rejected before specifications with the named URL, log path, and start remedy and without a raw stack trace.",
      "verify": "pnpm --filter @holocron/web run e2e:origin-negative",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Success, failure, SIGINT, and SIGTERM each remove every owned descendant while preserving Postgres, the unrelated sentinel, and service logs.",
      "verify": "pnpm --filter @holocron/web run e2e:lifecycle-negative",
      "maps_to_ac": "AC-4"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "primary": false,
      "description": "The cold CI job provisions real Postgres, installs both browsers, invokes pnpm e2e:web, uploads failure artifacts, and has no continue-on-error bypass.",
      "verify": "pnpm exec actionlint .github/workflows/e2e-web.yml",
      "maps_to_ac": "AC-5"
    }
  ]
}
-->

</details>
