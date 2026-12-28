================================================================================
TASK: DRL-001 - Rehearse the whole update-and-trouble drill on throwaway Workers with no Fulcrum host in it
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-updates-and-trouble
> Effort: 2 (The edit is one test file with tight criteria, but a failure can only be diagnosed from real Workers, a real cron and a run of about 25 minutes.)
> Covers: UC-ARCH-05/AC-2, UC-ARCH-05/AC-3, UC-ARCH-05/AC-4

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The operator can rehearse the refused update, the wrong-content page and the door-only break in one command on throwaway Workers, with Cloudflare as the only thing it needs.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never deploy to, break, roll back or edit holocron-archive, holocron-web, holocron-monitor or a page on docs.holocrnlib.com; every Worker the drill touches carries its own run id.
- Never write the monitor's tables, fire its schedule by hand or feed the receiver a message: the deployed monitor's own cron is the only author.
- Never shorten the poll, drop its expected text, widen the 300-second bound or loosen a count to make the shorter drill pass.
- Never print a door key, not even in a failure.
- Do not disconnect any machine or change network settings to simulate an unreachable host.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] The rehearsal passes on real run-scoped Workers from a machine that cannot reach a Fulcrum host, and leaves nothing behind.
- [ ] The refused promotion leaves the same version deployed, followed by ok probes of both targets and no message.
- [ ] The ledger holds exactly the four expected messages, each break's within 300 seconds.
- [ ] At least 60 samples, 0 failed, with mismatches only inside the wrong-content window; the negative control passes too.
- [ ] Starting it with no Cloudflare login names that and creates nothing.
- [ ] The scenario and surface policy no longer mention a Fulcrum update or hive output.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: On main at f7e134d70 the drill is complete and strict, but its fixture refuses to start without PLATFORM_IT=1 'because its private hive is PROVISIONED on kamino', requires hc exec to reach kamino, opens a private hive world and runs a stop, release and start as leg 2. It also prints a 'hive:' line that gate step 14 now requires to be absent. The scenario opens with 'A Fulcrum update never touches public pages', and the surface policy accepts 'stopped hive on' and 'started hive on' as proof. Legs 1, 3 and 4, the poll, the negative control and the teardown need no hive.

Gap: The owner cut the hive steps on 2026-12-09 and the hive outcome is parked, so gate step 14 cannot pass. After the cut, the refused-promotion leg also needs its own wait for the monitor's next probes.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The rehearsal needs only Cloudflare [PRIMARY]
  GIVEN: an operator machine logged in to the project's Cloudflare account, whose preview archive database has every migration, and which cannot reach kamino or any Fulcrum host
  WHEN:  the J-OPERATE rehearsal is run with the gate's command
  THEN:  it passes with only the poller's negative control left out, its output names no hive command, host or release, and afterwards no run-scoped Worker, database or live door client is left

AC-2: A refused archive update leaves the old version serving
  GIVEN: the run-scoped door serving one version at 100%, with the monitor probing it and the page
  WHEN:  a version whose public address is blank is promoted
  THEN:  the promotion refuses, the same version is still the only one deployed and still answers a real MCP client, the monitor's next scheduled probes of both the page and the door are ok, and no message has reached the receiver by then

AC-3: Each break is told once, by its own name, in time
  GIVEN: the same stack with an empty message ledger
  WHEN:  the page answers 200 without its marker and is put back, and then the door alone is broken and rolled back
  THEN:  the ledger holds exactly WRONG CONTENT, RECOVERED, DOOR, RECOVERED in that order, each break's message arrives within 300 seconds of the break, and nothing says the pages are down

AC-4: The reader's poll never fails, and could have
  GIVEN: the product's own poller sampling the page every 10 seconds with the page's marker as its expected text
  WHEN:  the drill runs through every leg
  THEN:  at least 60 samples are recorded, none is anything but 200, content mismatches appear only inside the drill's own wrong-content window and at least one appears there; the separate negative control still records 503s while the page is down

AC-5: It stops early for a true reason
  GIVEN: a machine with no Cloudflare login, or a login to another account
  WHEN:  the rehearsal is started
  THEN:  it fails before creating anything and names the missing login or the wrong account; no message gives Fulcrum, a hive or kamino as a reason

AC-6: The journey says what is drilled now
  GIVEN: the J-OPERATE scenario and its surface policy
  WHEN:  someone reads them beside the owner's 2026-12-09 decision
  THEN:  they describe a refused archive update, a wrong-content page and a door-only break told within five minutes, and neither describes nor accepts hive output as evidence


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/tests/sprint-06/j-operate.e2e.test.ts (MODIFY)
- .spec/scenarios/journeys/J-OPERATE.scenario.md (MODIFY)
- .spec/e2e-policy/operate-journey-surface.json (MODIFY)

writeProhibited:
- packages/platform/ — HUPD-001 and the hive harness stay as history; the drill only stops using them.
- scripts/hive-release.sh — Fulcrum's own release, out of scope since 2026-12-09.
- packages/monitor/ — The monitor and its run-scoped stack are landed and are used here as they are.
- packages/archive/scripts/promote-archive.mjs — DPL-001 changes it. The drill already hands it a run-scoped key.
- .spec/prds/archive-fulcrum-split/ — The old sprint's task files and flow list are history.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Reuse openMonitorStack, the real poller and the real promotion command; add no second copy of any of them.
- Keep J-OPERATE in the journey's test name and out of the negative control's, because the gate selects by it.
- Keep the log lines the gate reads: the refused promotion, the failed-of-total poll count and each message title. Drop the hive line.
- Keep the declared evidence artifact, without its hive fields.
- Pass the commit hooks and commit the work.

Ask First:
- Applying a migration to the production archive database.
- Changing the monitor, the poller or the promotion command because the shorter drill exposed a fault in one.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/tests/sprint-06/j-operate.e2e.test.ts (MODIFY): The drill without its hive world, helpers, leg, precondition and evidence fields; a fresh-probe wait after the refused promotion
- .spec/scenarios/journeys/J-OPERATE.scenario.md (MODIFY): The journey as the owner cut it
- .spec/e2e-policy/operate-journey-surface.json (MODIFY): The surface policy without hive lines as accepted product evidence

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/tests/sprint-06/j-operate.e2e.test.ts [PRIMARY PATTERN]
   - Lines: 940-1033
   - Focus: The fixture: the PLATFORM_IT and kamino refusals and the private hive start that must go
2. packages/archive/tests/sprint-06/j-operate.e2e.test.ts
   - Lines: 1200-1315
   - Focus: Legs 1 and 2. Leg 2 holds the only wait for fresh ok probes after the refused promotion, so deleting it whole would leave 'no message was raised' checked before the cron had run
3. packages/monitor/tests/integration/harness/monitor-stack.ts
   - Focus: What openMonitorStack({ door: true }) deploys, returns and tears down
4. AGENTS.md
   - Focus: § Archive Worker changes: the promotion's order, and applying a missing preview migration
5. .spec/e2e-policy/operate-journey-surface.json
   - Focus: The accepted product lines and the banned fakes

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Any Fulcrum stop, release or start, and any replacement for it (UC-ARCH-05 AC-1).
- The pages-down alert: the monitor's own page-alerts flow already proves it on a throwaway page.
- Running the production gate.
- The duplicated poll parser and harness helpers listed in docs/code-quality/known-problems.md.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No path in the drill can reach a hive, hc or kamino, and no leftover helper, type or constant remains.
- The refused-promotion leg waits for probes made after the refusal before it counts messages.
- Message counts, order, the 300-second bound, the 60-sample floor and the mismatch window are as strict as before.
- The evidence is a real run on real Workers, with a teardown that left nothing.

Should check:
- The gate's grep for hive wording finds nothing in the captured log, test names included.
- If an opt-in variable stays, its message gives the live Cloudflare deploy as the reason, and the gate's PLATFORM_IT=1 still works.
- The surface policy still bans every fake it banned.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** DPL-001 (Rehearses the Doppler-only archive and website promotion commands after DPL-001 lands), MST-001 (Rehearses the monitor status and alert loop after MST-001 fixes the silent-heartbeat verdict)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "cloudflare:holocron-archive-preview"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/archive/tests/sprint-06/j-operate.e2e.test.ts (MODIFY)",
      ".spec/scenarios/journeys/J-OPERATE.scenario.md (MODIFY)",
      ".spec/e2e-policy/operate-journey-surface.json (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/ (HUPD-001 and the hive harness stay as history; the drill only stops using them.)",
      "scripts/hive-release.sh (Fulcrum's own release, out of scope since 2026-12-09.)",
      "packages/monitor/ (The monitor and its run-scoped stack are landed and are used here as they are.)",
      "packages/archive/scripts/promote-archive.mjs (DPL-001 changes it. The drill already hands it a run-scoped key.)",
      ".spec/prds/archive-fulcrum-split/ (The old sprint's task files and flow list are history.)"
    ]
  },
  "requirements": [
    {
      "description": "J-OPERATE runs start to finish on run-scoped Workers without opening, calling, configuring or mentioning a Fulcrum hive, and removes everything it created on every path.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "After the refused promotion the drill proves the serving version is unchanged and waits for a fresh ok probe of both targets before it claims that no message was raised.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "One correctly named message per break inside five minutes, one recovery per break, and no other message, all sent by the deployed monitor on its own cron.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The zero-failure claim covers at least ten minutes of sighted samples across all remaining legs, and the negative control still proves the poll can fail.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Every precondition the rehearsal checks is one it really needs, and its refusal names that one.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "The scenario text and the governed surface policy match the drill as cut, keeping every ban on mocks, skips, hand-fired crons and dry runs.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/tests/sprint-06/j-operate.e2e.test.ts",
    ".spec/scenarios/journeys/J-OPERATE.scenario.md",
    ".spec/e2e-policy/operate-journey-surface.json"
  ],
  "task_id": "DRL-001",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "cabc142f383dac9c4d56776873db5ec069878bfd",
  "task": "DRL-001",
  "test_summary": {
    "changed_files": [
      "packages/archive/tests/sprint-06/j-operate.e2e.test.ts",
      ".spec/scenarios/journeys/J-OPERATE.scenario.md",
      ".spec/e2e-policy/operate-journey-surface.json"
    ],
    "risks": [
      "The first control on 00d744646 exited 1 after Wrangler deleted the Workers and was denied a legacy Sites KV lookup. The fix accepts only that specific lookup error and requires explicit Worker-not-found responses. The stack uses no Sites KV.",
      "One concurrent local harness run failed because the 404 arrived before Wrangler logged GET /nope. All focused checks passed in a separate run on the same commit.",
      "OPS-02, OPS-05 and OPS-20: Cloudflare reported 116 monitor D1 rows read and 29 written for the first control, and 265 read and 87 written for the full journey. These runs differ in duration and scope. All three reservations settled at a conservative estimated $0.03 total against $2. Exact billing was unavailable.",
      "The Cloudflare operations rule graph was available, but the full guides and mounted Ship Commander check were unavailable. Project checks ran directly with cached Fallow 3.20.0 and lint on an export of HEAD. Independent review remains with the sprint driver.",
      "The drill used no Fulcrum host. Host reachability was not tested because the run terms allowed only Cloudflare access."
    ],
    "summary": "J-OPERATE now rehearses a refused archive update, wrong content and a door-only failure on temporary Cloudflare Workers. It checks the sole serving version and the first scheduled probes after refusal, keeps the ten-minute reader poll and verifies Worker removal. The scenario and evidence policy match the drill. Both live selectors passed on the candidate. No production access, release or network change occurred.",
    "tests": [
      {
        "command": "PLATFORM_IT=1 pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE --retry=0",
        "output": "Exit 0, 1 passed and 1 skipped by selection. Run 20261227t185808z-abe4 refused the candidate at 19:04:32.562 UTC. Version 2674b679-6323-46bd-b01a-1a2fc437a0d9 stayed at 100% and answered MCP. The first page and door probes passed at 19:05:02.143 and 19:05:03.795 with zero messages. Rollback restored the same version.",
        "result": "pass"
      },
      {
        "command": "Cross-check J-OPERATE.json against j-operate-poll.log and /tmp/j-operate.log",
        "output": "60 HTTP 200 samples over 614 seconds, 10–11 seconds apart. All 12 mismatches were inside the wrong-content window. Exactly four accepted messages in order: WRONG CONTENT (117.283s), RECOVERED, DOOR (118.058s), RECOVERED. No PAGES alert or obsolete gate matches.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL --retry=0",
        "output": "Exit 0, 1 passed and 1 skipped by selection. Run 20261227t184704z-7503 recorded 200, 200, 503, 503, 503, 200.",
        "result": "pass"
      },
      {
        "command": "Check each run via Cloudflare Worker settings, D1 database lookup and a parameterized preview client_keys query",
        "output": "Both candidate runs and the earlier failed control returned 404/10007 for all four Workers per run. No temporary databases or live clients remained. All four issued clients had revocation records.",
        "result": "pass"
      },
      {
        "command": "Run each selector with PLATFORM_IT=1, an empty HOME and no Cloudflare credentials",
        "output": "Both exited 1 as expected with Wrangler is not logged in to Cloudflare. Neither reached fixture setup.",
        "result": "pass"
      },
      {
        "command": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/archive/tests/sprint-06/j-operate.e2e.test.ts --policy .spec/e2e-policy/operate-journey-surface.json --governed",
        "output": "surface_ok=true. All original bans retained. Scope and obsolete-reference checks passed.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts tests/sprint-06/forward-only-migrations.test.ts tests/sprint-06/promote-target.test.ts tests/sprint-06/rdr-004-missing-secrets.test.ts",
        "output": "29 passed across 4 files, including real wrangler dev.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts",
        "output": "14 passed across 5 files in workerd.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/monitor exec vitest run tests/integration/status-verdict.test.ts tests/integration/text.helpers.test.ts tests/integration/scaffold.test.ts --reporter=default",
        "output": "41 passed across 3 files.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck && corepack pnpm@9.15.4 run fallow:boundaries && corepack pnpm@9.15.4 run lint",
        "output": "All exited 0. Lint checked 1,875 files with 739 warnings and 217 informational diagnostics. Commit hooks passed.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=node_modules/.cache/ship-commander/unit.json",
        "output": "820 passed, 31 skipped, 0 failed with TMPDIR resolved to its physical path.",
        "result": "pass"
      }
    ]
  }
}
```
