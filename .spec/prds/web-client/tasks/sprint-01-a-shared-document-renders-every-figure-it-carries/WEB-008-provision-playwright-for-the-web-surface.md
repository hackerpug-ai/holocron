# Task WEB-008: Provision Playwright for the web surface
> Status: ✅ Completed
> Commit: df2a01121f2763fdccc85896415f9fb669cef29a
> Reviewer: nextjs-reviewer
> Completed: 2026-09-01T07:04:03Z

## What this does

The package-local runner installs and lists both engines, passes a real smoke navigation in each engine, and retains a trace plus video for an intentional failure.

## Why

Provision a deterministic Playwright surface for packages/web that tests the built vinext Worker in Chromium and WebKit.

## How to verify

`pnpm --filter @holocron/web exec playwright test --list`

## Scope

- package.json
- pnpm-lock.yaml
- packages/web/package.json
- packages/web/playwright.config.ts
- packages/web/e2e/fixtures/reference-flow.ts
- packages/web/e2e/smoke.spec.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P0
> Points: 2
> Wave: B
> Task type: implementation
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `pnpm --filter @holocron/web exec playwright test --list`
- **Typecheck:** `pnpm --filter @holocron/web run typecheck`
- **Lint:** `pnpm --filter @holocron/web run lint`

## Outcome

The package-local runner installs and lists both engines, passes a real smoke navigation in each engine, and retains a trace plus video for an intentional failure.

## Critical constraints

- Use the package-local Playwright CLI and the externally supplied built vinext Worker.
- Retain trace and video artifacts for failed real-browser attempts.
- Run Chromium and WebKit with retries disabled.
- Never start next dev from Playwright.
- Never intercept document or asset requests with page.route, HAR replay, mocks, or stubs.
- Never skip either browser project.
- Exactly two projects: chromium and webkit.
- Exactly retries=0.
- Real failure artifacts must be non-empty.

## Done when

- [ ] AC-1: then the configuration exposes exactly `chromium` and `webkit`, uses `retries=0`, and retains trace and video only on failure.
- [ ] AC-2: then both browsers receive HTTP `200` from the Worker and the configuration starts neither `next dev` nor an intercepted response.
- [ ] AC-3: then the pinned CLI prints one concrete version and installs both `chromium` and `webkit` with exit code `0`.
- [ ] AC-4: then Playwright exits non-zero and writes a non-empty `trace.zip` plus a non-empty `video.webm` for that failed attempt.
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Provision a deterministic Playwright surface for packages/web that tests the built vinext Worker in Chromium and WebKit.

**Success state:** The package-local runner installs and lists both engines, passes a real smoke navigation in each engine, and retains a trace plus video for an intentional failure.

## Acceptance criteria

### AC-1: Pinned two-browser Playwright configuration [PRIMARY]

- **GIVEN:** Given the package-local Playwright installation and the real smoke specification,
- **WHEN:** when Playwright lists the configured projects and executes a failing run,
- **THEN:** then the configuration exposes exactly `chromium` and `webkit`, uses `retries=0`, and retains trace and video only on failure.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Playwright CLI
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test --list`

#### Scenario contract

```json
{
  "id": "SC-WEB-008-1",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "Playwright CLI",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the WebKit project is removed",
      "the configuration is replaced by a stub with an empty project array",
      "failure artifact retention is omitted"
    ]
  },
  "evidence": {
    "artifact_type": "stdout"
  },
  "cases": [
    {
      "start_ref": "browser_installation",
      "action": {
        "actor": "test operator",
        "steps": [
          "Run the package-local Playwright version command.",
          "List the configured tests and projects.",
          "Inspect the resolved configuration through a real Playwright invocation."
        ]
      },
      "end_state": {
        "must_observe": [
          "The project list contains exactly `chromium` and `webkit`.",
          "The resolved retry value is `0`.",
          "Failure retention is configured as `trace=retain-on-failure` and `video=retain-on-failure`."
        ],
        "must_not_observe": [
          "No empty project list (`0 projects`) is accepted.",
          "No default retry value replaces `retries=0`."
        ]
      }
    }
  ]
}
```

### AC-2: Smoke tests use the externally supplied built Worker [PRIMARY]

- **GIVEN:** Given a real vinext Worker already built and supplied through the Playwright base URL,
- **WHEN:** when the Chromium and WebKit smoke projects navigate to the public reader,
- **THEN:** then both browsers receive HTTP `200` from the Worker and the configuration starts neither `next dev` nor an intercepted response.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** real vinext Worker
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1 && pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=webkit --workers=1`

#### Scenario contract

```json
{
  "id": "SC-WEB-008-2",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "real vinext Worker",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the Worker is disconnected from the base URL",
      "page navigation is replaced by page.route mock interception",
      "the target serves a static placeholder instead of the built Worker"
    ]
  },
  "evidence": {
    "artifact_type": "stdout"
  },
  "cases": [
    {
      "start_ref": "worker_target",
      "action": {
        "actor": "test operator",
        "steps": [
          "Start the built vinext Worker outside Playwright.",
          "Run the smoke specification once in Chromium.",
          "Run the same smoke specification once in WebKit."
        ]
      },
      "end_state": {
        "must_observe": [
          "Chromium records public reader status `200`.",
          "WebKit records public reader status `200`.",
          "The two project summaries contain `2 passed` and `0 skipped`."
        ],
        "must_not_observe": [
          "No empty page or `0 passed` summary is accepted.",
          "No `next dev` process or Playwright route interception appears."
        ]
      }
    }
  ]
}
```

### AC-3: Deterministic browser installation [PRIMARY]

- **GIVEN:** Given a cold package installation,
- **WHEN:** when the documented Playwright install and version commands run,
- **THEN:** then the pinned CLI prints one concrete version and installs both `chromium` and `webkit` with exit code `0`.
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Playwright browser installer
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright install chromium webkit && pnpm --filter @holocron/web exec playwright --version`

#### Scenario contract

```json
{
  "id": "SC-WEB-008-3",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "Playwright browser installer",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "one browser installation is omitted",
      "the installer is replaced by a no-op stub",
      "the package-local version is disconnected from the runner"
    ]
  },
  "evidence": {
    "artifact_type": "stdout"
  },
  "cases": [
    {
      "start_ref": "browser_installation",
      "action": {
        "actor": "test operator",
        "steps": [
          "Install Chromium and WebKit with the package-local Playwright CLI.",
          "Print the Playwright CLI version.",
          "Launch each installed browser through the smoke project."
        ]
      },
      "end_state": {
        "must_observe": [
          "The install command exits with code `0`.",
          "The version output matches `Version <number>`.",
          "Exactly `2` installed browser projects launch successfully."
        ],
        "must_not_observe": [
          "No missing-browser error or `0 browsers` state is accepted.",
          "No globally installed Playwright binary supplies the version."
        ]
      }
    }
  ]
}
```

### AC-4: Real failure artifacts are retained [PRIMARY]

- **GIVEN:** Given a real browser navigation to the built Worker and an intentionally false assertion,
- **WHEN:** when the smoke run fails,
- **THEN:** then Playwright exits non-zero and writes a non-empty `trace.zip` plus a non-empty `video.webm` for that failed attempt.
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Playwright artifact recorder
- **TDD_STATE:** `none`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1`

#### Scenario contract

```json
{
  "id": "SC-WEB-008-4",
  "test_tier": "e2e",
  "primary": true,
  "verification_service": "Playwright artifact recorder",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the browser action is removed and failure is generated by a stub",
      "trace recording is omitted",
      "video recording is disabled"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact"
  },
  "cases": [
    {
      "start_ref": "intentional_failure_run",
      "action": {
        "actor": "test operator",
        "steps": [
          "Enable the documented intentional failing assertion.",
          "Run the Chromium smoke specification against the built Worker.",
          "Inspect the failed attempt artifact directory."
        ]
      },
      "end_state": {
        "must_observe": [
          "The real browser run exits with code `1`.",
          "A non-empty artifact named `trace.zip` exists.",
          "A non-empty artifact named `video.webm` exists."
        ],
        "must_not_observe": [
          "No empty artifact file (`0 bytes`) is accepted.",
          "No success exit code `0` is reported for the deliberate failure."
        ]
      }
    }
  ]
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The resolved Playwright configuration reports exactly two projects, zero retries, and retain-on-failure trace/video policies. | `pnpm --filter @holocron/web exec playwright test --list` |
| TC-2 | AC-2 | Chromium and WebKit each navigate through the externally started vinext Worker and return HTTP 200 without interception. | `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1` |
| TC-3 | AC-3 | A cold browser install produces the pinned Playwright version and launches both installed engines. | `pnpm --filter @holocron/web exec playwright install chromium webkit` |
| TC-4 | AC-4 | An intentional real-browser assertion failure produces non-empty trace.zip and video.webm artifacts and a non-zero exit. | `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1` |

## Reading list

1. packages/web/next.config.ts [PRIMARY PATTERN]
2. packages/web/package.json
3. .spec/prds/web-client/e2e-testing.md
4. .spec/prds/web-client/ROADMAP.md
5. .spec/prds/web-client/designs/concepts/Public Reader.dc.html
6. .spec/prds/web-client/designs/RESTYLE-MAP.md
7. .spec/prds/web-client/designs/COMPONENT-GAPS.md

## Guardrails

### WRITE-ALLOWED

- package.json
- pnpm-lock.yaml
- packages/web/package.json
- packages/web/playwright.config.ts
- packages/web/e2e/fixtures/reference-flow.ts
- packages/web/e2e/smoke.spec.ts

### WRITE-PROHIBITED

- packages/web/app/**
- packages/web/components/**
- packages/platform/**
- packages/docs-reader/**
- .github/workflows/**
- .spec/**
- **/*.snap

## Code pattern and design

### References

- .spec/prds/web-client/designs/concepts/Public Reader.dc.html
- .spec/prds/web-client/designs/RESTYLE-MAP.md
- .spec/prds/web-client/designs/COMPONENT-GAPS.md

### Pattern

A browser harness observes the public reader as a complete edge-served document, with browser state kept outside production components.

**Pattern source:** .spec/prds/web-client/designs/concepts/Public Reader.dc.html

### Interaction notes

- None.

**Anti-pattern:** Do not add test hooks, Client Components, snapshots, or browser-only production branches to satisfy the harness.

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
- **Rationale:** This task establishes the Next.js web package's real-browser test boundary and requires App Router-aware Playwright configuration.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `pnpm --filter @holocron/web exec playwright test --list`
- **AC-2:** `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1 && pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=webkit --workers=1`
- **AC-3:** `pnpm --filter @holocron/web exec playwright install chromium webkit && pnpm --filter @holocron/web exec playwright --version`
- **AC-4:** `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1`
- **VG-1:** `pnpm --filter @holocron/web exec playwright --version` — Command exits 0 against the real configured surface.
- **VG-2:** `pnpm --filter @holocron/web exec playwright install chromium webkit` — Command exits 0 against the real configured surface.
- **VG-3:** `pnpm --filter @holocron/web exec playwright test --list` — Command exits 0 against the real configured surface.
- **VG-4:** `pnpm --filter @holocron/web run typecheck` — Command exits 0 against the real configured surface.
- **VG-5:** `pnpm --filter @holocron/web run lint` — Command exits 0 against the real configured surface.
- **VG-6:** `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1` — Command exits 0 against the real configured surface.
- **VG-7:** `pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=webkit --workers=1` — Command exits 0 against the real configured surface.
- **VG-8:** `rg -n "page\.route|routeFromHAR|mock|stub|skip\(|test\.skip|describe\.skip|next dev" packages/web/e2e packages/web/playwright.config.ts` — The scan returns no prohibited harness pattern.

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
- PLAT-003
- WEB-001

### Blocks

- WEB-009
- WEB-010

## Notes

### PRD references

- .spec/prds/web-client/ROADMAP.md#sprint-1
- .spec/prds/web-client/e2e-testing.md#playwright
- .spec/prds/web-client/e2e-testing.md#browser-matrix

### Capabilities

- CAP-EDGE-01

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "WEB-008",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "worker_target": {
      "seed_method": "cli",
      "description": "Build packages/web with the real vinext Worker command and start that generated Worker on 127.0.0.1:8788 against the real Hono origin.",
      "records": [
        "one built packages/web Worker target",
        "one reachable Hono origin at http://127.0.0.1:4111",
        "one seeded public document share-e2e-figures"
      ]
    },
    "browser_installation": {
      "seed_method": "cli",
      "description": "Install the repository-pinned Playwright Chromium and WebKit browser binaries through the package-local Playwright CLI.",
      "records": [
        "Chromium browser binary",
        "WebKit browser binary",
        "package-local Playwright version"
      ]
    },
    "intentional_failure_run": {
      "seed_method": "cli",
      "description": "Run the real smoke specification against the built Worker with an opt-in assertion that deliberately expects an absent literal.",
      "records": [
        "one deliberate Playwright assertion failure",
        "one real browser page navigation",
        "one Playwright output directory"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "Given the package-local Playwright installation and the real smoke specification, when Playwright lists the configured projects and executes a failing run, then the configuration exposes exactly `chromium` and `webkit`, uses `retries=0`, and retains trace and video only on failure.",
      "verify": "pnpm --filter @holocron/web exec playwright test --list",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-008-1",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "Playwright CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the WebKit project is removed",
            "the configuration is replaced by a stub with an empty project array",
            "failure artifact retention is omitted"
          ]
        },
        "evidence": {
          "artifact_type": "stdout"
        },
        "cases": [
          {
            "start_ref": "browser_installation",
            "action": {
              "actor": "test operator",
              "steps": [
                "Run the package-local Playwright version command.",
                "List the configured tests and projects.",
                "Inspect the resolved configuration through a real Playwright invocation."
              ]
            },
            "end_state": {
              "must_observe": [
                "The project list contains exactly `chromium` and `webkit`.",
                "The resolved retry value is `0`.",
                "Failure retention is configured as `trace=retain-on-failure` and `video=retain-on-failure`."
              ],
              "must_not_observe": [
                "No empty project list (`0 projects`) is accepted.",
                "No default retry value replaces `retries=0`."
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
      "description": "Given a real vinext Worker already built and supplied through the Playwright base URL, when the Chromium and WebKit smoke projects navigate to the public reader, then both browsers receive HTTP `200` from the Worker and the configuration starts neither `next dev` nor an intercepted response.",
      "verify": "pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1 && pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=webkit --workers=1",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-008-2",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "real vinext Worker",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the Worker is disconnected from the base URL",
            "page navigation is replaced by page.route mock interception",
            "the target serves a static placeholder instead of the built Worker"
          ]
        },
        "evidence": {
          "artifact_type": "stdout"
        },
        "cases": [
          {
            "start_ref": "worker_target",
            "action": {
              "actor": "test operator",
              "steps": [
                "Start the built vinext Worker outside Playwright.",
                "Run the smoke specification once in Chromium.",
                "Run the same smoke specification once in WebKit."
              ]
            },
            "end_state": {
              "must_observe": [
                "Chromium records public reader status `200`.",
                "WebKit records public reader status `200`.",
                "The two project summaries contain `2 passed` and `0 skipped`."
              ],
              "must_not_observe": [
                "No empty page or `0 passed` summary is accepted.",
                "No `next dev` process or Playwright route interception appears."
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
      "description": "Given a cold package installation, when the documented Playwright install and version commands run, then the pinned CLI prints one concrete version and installs both `chromium` and `webkit` with exit code `0`.",
      "verify": "pnpm --filter @holocron/web exec playwright install chromium webkit && pnpm --filter @holocron/web exec playwright --version",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-008-3",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "Playwright browser installer",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "one browser installation is omitted",
            "the installer is replaced by a no-op stub",
            "the package-local version is disconnected from the runner"
          ]
        },
        "evidence": {
          "artifact_type": "stdout"
        },
        "cases": [
          {
            "start_ref": "browser_installation",
            "action": {
              "actor": "test operator",
              "steps": [
                "Install Chromium and WebKit with the package-local Playwright CLI.",
                "Print the Playwright CLI version.",
                "Launch each installed browser through the smoke project."
              ]
            },
            "end_state": {
              "must_observe": [
                "The install command exits with code `0`.",
                "The version output matches `Version <number>`.",
                "Exactly `2` installed browser projects launch successfully."
              ],
              "must_not_observe": [
                "No missing-browser error or `0 browsers` state is accepted.",
                "No globally installed Playwright binary supplies the version."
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
      "description": "Given a real browser navigation to the built Worker and an intentionally false assertion, when the smoke run fails, then Playwright exits non-zero and writes a non-empty `trace.zip` plus a non-empty `video.webm` for that failed attempt.",
      "verify": "pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-WEB-008-4",
        "test_tier": "e2e",
        "primary": true,
        "verification_service": "Playwright artifact recorder",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the browser action is removed and failure is generated by a stub",
            "trace recording is omitted",
            "video recording is disabled"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact"
        },
        "cases": [
          {
            "start_ref": "intentional_failure_run",
            "action": {
              "actor": "test operator",
              "steps": [
                "Enable the documented intentional failing assertion.",
                "Run the Chromium smoke specification against the built Worker.",
                "Inspect the failed attempt artifact directory."
              ]
            },
            "end_state": {
              "must_observe": [
                "The real browser run exits with code `1`.",
                "A non-empty artifact named `trace.zip` exists.",
                "A non-empty artifact named `video.webm` exists."
              ],
              "must_not_observe": [
                "No empty artifact file (`0 bytes`) is accepted.",
                "No success exit code `0` is reported for the deliberate failure."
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
      "description": "The resolved Playwright configuration reports exactly two projects, zero retries, and retain-on-failure trace/video policies.",
      "verify": "pnpm --filter @holocron/web exec playwright test --list",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Chromium and WebKit each navigate through the externally started vinext Worker and return HTTP 200 without interception.",
      "verify": "pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "A cold browser install produces the pinned Playwright version and launches both installed engines.",
      "verify": "pnpm --filter @holocron/web exec playwright install chromium webkit",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "An intentional real-browser assertion failure produces non-empty trace.zip and video.webm artifacts and a non-zero exit.",
      "verify": "pnpm --filter @holocron/web exec playwright test e2e/smoke.spec.ts --project=chromium --workers=1",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
