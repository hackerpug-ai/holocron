# LOC-005 - Let the withdrawal test suite run against a reader bound to the archive

================================================================================
TASK: LOC-005 - Let the withdrawal test suite run against a reader bound to the archive
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     1
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 1 (One setup hunk in one test file, checked locally.)
> Covers: No use case directly. It fixes LRD-001, which must pass this suite and may not edit it (engineering-manager ruling q-01-02).

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The withdrawal suite reaches the archive through the reader's ARCHIVE binding, so it can judge LRD-001's reader, and every check in it is as strong as before.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change an assertion, a test case, or any line outside the permitted hunk under ENGINEERING.
- Never change the reader to make this suite pass. If a case still fails on the candidate after the hunk, report it as a possible reader defect and stop.
- Never write in LRD-001's worktree or edit TASK-LRD-001.md; that task is in flight.
- Never deploy, and never read or write a remote Cloudflare account.
- Never start a web build with less than 3000 MB of memory available, and never run two at once.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] On the pinned candidate the suite fails AC-1, AC-2 and AC-3 before the hunk and passes all four cases after it.
- [ ] The suite passes all four cases on this task's own commit.
- [ ] The commit's diff is the permitted hunk and nothing else.
- [ ] The report holds the receipts listed under ENGINEERING.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The suite writes one config, archive.json, named after the ARCHIVE binding's service (holocron-archive-rehearsal). It gives that config to two local Workers: the D1 helper from getPlatformProxy (line 90), and the real archive entry from unstable_dev (line 111), which exports PublicReader.

Gap: Both register under the same name in the local Worker registry, and the helper has no PublicReader. On main nothing notices, because the reader still loads documents over the suite's HTTP address. LRD-001's reader uses the binding, so it gets "Worker does not export an entrypoint named "PublicReader"" and answers 502.

Evidence so far: LRD-001's paired probe answered 502 with the shared name and the archive's own 404 when only the helper's name changed. The full corrected suite has not run on the candidate yet; this task runs it.

Record:
- Ruling: q-01-02, engineering-manager, option 2: a separate, independently reviewed test repair.
- Original task: .spec/tasks/oc-links-open-on-cloud-archive/TASK-LRD-001.md, published sha256 53e9d7ceefa01c57a5367e5895897d9679e36c631dd5ed0d0316c0abd1620e7b.
- LRD-001 candidate: 427ce1bdc582ec7f8037adadb75ee055a491f56d. Its copy of this suite is identical to main's: sha256 69b9fe689fa635a03b39b269695c6955bb363c16a11c381f3c9735bb6ba7bebc.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The suite can judge a reader that uses the binding [PRIMARY]
  GIVEN: a disposable local checkout of LRD-001's pinned candidate
  WHEN:  the full suite runs as it is, and again after only the permitted hunk is applied
  THEN:  the first run fails AC-1 and AC-2 with 502 instead of 404 and AC-3 with 0 archive reads instead of 2, and passes AC-4; the second run passes all four

AC-2: Nothing else in the suite changes
  GIVEN: this task's own commit
  WHEN:  the full suite runs on it and the commit is compared with its base
  THEN:  all four cases pass and the diff is exactly the permitted hunk

On main the suite already passes, so there is no failing run on this task's own branch. The pair of runs on the candidate is the failing-first proof.

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs (MODIFY, helper setup in lines 78-94 only)

writeProhibited:
- packages/web/proxy.ts, packages/web/lib/ and packages/web/app/ — The reader is LRD-001's. A reader defect is reported, not fixed here.
- packages/web/wrangler.jsonc — LOC-002 owns the rehearsal build and its ARCHIVE binding.
- packages/archive/ — The archive reader, its migrations and its test harness are used as they are.
- packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs — LRD-001's own suite, in flight.
- .spec/tasks/oc-links-open-on-cloud-archive/TASK-LRD-001.md — It stays byte for byte as published.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep the helper on the same d1_databases and the same persist path. That is what makes it the same database the archive entry reads.
- Keep archive.json, its name and its use by unstable_dev as they are.
- Run the candidate pair in one checkout, so the hunk is the only difference between the two runs.
- Pass the commit hooks and commit the work.

Ask First:
- Any change to the permitted hunk.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs (MODIFY): getPlatformProxy reads its own generated config with its own local Worker name

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs [PRIMARY PATTERN]
   - Lines: 64-115
   - Focus: The shared config, the D1 helper, and the archive entry that must keep the service name
2. packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs
   - Lines: 143-199, 240-299
   - Focus: Cleanup, how the helper seeds and counts, and the four cases that must not change
3. packages/web/wrangler.jsonc
   - Lines: 86-104
   - Focus: The ARCHIVE binding's service and entrypoint
4. packages/web/proxy.ts at 427ce1bdc582ec7f8037adadb75ee055a491f56d
   - Lines: 497-514
   - Focus: For the reviewer: the branch that keeps a withdrawn page out of the cache

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Any repair to LRD-001's reader, and rerunning LRD-001's own checks: the run does that once this lands
- The comment at lines 74-76 about the HTTP origin, which AC-4 still uses
- Changing how local Workers register, or the suite's build and cleanup

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The diff is exactly the permitted hunk: 11 lines added, 1 removed, one file.
- The archive config's name, the ARCHIVE binding and its PublicReader entrypoint, the shared D1, the counting wrapper, the cache probe, the outage injection and all assertions are intact.
- All three runs are in the report, with four case results each.
- The reviewer has seen a deliberately broken reader fail an existing assertion for the expected reason, as described next.

The broken reader: in a disposable checkout of the candidate with the hunk applied, make the reader store a withdrawn page. One way is to add this line at packages/web/proxy.ts:503, first inside `if (archiveBacked && status === 404) {`:

```ts
if (cache) event.waitUntil(cache.put(cacheKeyRequest(request, version), new Response(rendered.clone().body, { status, headers })));
```

Expected: AC-1 fails in inspect(), which finds `edge: 404` where it expects `edge: null`; the other three cases pass. A 502, or a failure in setup, does not count. Record what failed and discard the checkout.

Should check:
- The two runs on the candidate used the same checkout, and its suite file after the hunk has the same sha256 as this task's.
- No Worker process or .tmp/withdrawn-cache-* folder is left behind.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

The permitted hunk:

```diff
--- a/packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs
+++ b/packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs
@@ -87,8 +87,18 @@ before(async () => {
       d1_databases,
     }),
   );
+  // Under the archive's name this D1 helper hides PublicReader from ARCHIVE.
+  const helperConfig = join(cwd, "d1-helper.json");
+  writeFileSync(
+    helperConfig,
+    JSON.stringify({
+      name: "withdrawn-cache-d1-helper",
+      compatibility_date: target.compatibility_date,
+      d1_databases,
+    }),
+  );
   platform = await getPlatformProxy({
-    configPath: config,
+    configPath: helperConfig,
     persist: { path: join(state.persistTo, "v3") },
     remoteBindings: false,
   });
```

Proof commands, from the repository root:
- node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs
- corepack pnpm@9.15.4 -C packages/web exec biome check e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs
- corepack pnpm@9.15.4 run typecheck

Each run of the suite makes one web build. The machine has 7 GB of memory and other work runs on it. Before each run, wait until 3000 MB is available, and run one at a time:

```sh
until [ "$(free -m | awk '/^Mem:/ {print $7}')" -ge 3000 ]; do sleep 10; done
```

The pair on the candidate:
1. Make a disposable clone outside every worktree with git clone --shared, so the commit is there even if no branch holds it. Check out 427ce1bdc582ec7f8037adadb75ee055a491f56d, detached. Install with `corepack pnpm@9.15.4 install --offline --frozen-lockfile --ignore-scripts`.
2. Run the full suite unchanged. Keep the output and exit code.
3. Apply this task's committed diff with git apply. Check that git diff there shows only the hunk.
4. Run the full suite again. Keep the output and exit code.

Receipts the report needs:
- For each of the three runs (candidate before, candidate after, this task's commit): the commit, the command, the exit code, and the result of AC-1, AC-2, AC-3 and AC-4, with the error for each failure.
- The suite file's sha256 on the candidate before and after the hunk, and on this task's commit. The last two must match.
- git diff --stat of this task's commit against its base.

If a case still fails on the candidate after the hunk, save that run and report the task blocked, naming the case, the assertion and the values. Do not adjust the hunk, the reader or the assertion.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** LOC-003 (The withdrawal suite whose helper setup this task edits)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs (MODIFY)"
    ],
    "write_prohibited": [
      "packages/web/proxy.ts, packages/web/lib/ and packages/web/app/ (The reader is LRD-001's. A reader defect is reported, not fixed here.)",
      "packages/web/wrangler.jsonc (LOC-002 owns the rehearsal build and its ARCHIVE binding.)",
      "packages/archive/ (The archive reader, its migrations and its test harness are used as they are.)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/archive-reader.test.mjs (LRD-001's own suite, in flight.)",
      ".spec/tasks/oc-links-open-on-cloud-archive/TASK-LRD-001.md (It stays byte for byte as published.)"
    ]
  },
  "requirements": [
    {
      "description": "The full withdrawal suite runs twice in one disposable checkout of LRD-001 candidate 427ce1bdc582ec7f8037adadb75ee055a491f56d, before and after applying only the permitted hunk. Before, AC-1, AC-2 and AC-3 fail on the Worker-name collision and AC-4 passes. After, all four pass. The report keeps the four case results of each run.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The full withdrawal suite passes all four cases on this task's own commit. That commit differs from its base only by the permitted hunk, so the archive config and its service name, the ARCHIVE binding, the shared local D1, the counting wrapper, the cache probe, the outage injection, the four cases and every assertion are unchanged.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs"
  ],
  "task_id": "LOC-005",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "eef592c20dbabebd372711c7e0ef676a4b22fb7a",
  "task": "LOC-005",
  "test_summary": {
    "changed_files": [
      "packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs"
    ],
    "risks": [
      "Local proof only. No remote Cloudflare access or deployment. Independent review of the exact commit remains with the sprint driver.",
      "The mounted check tool and Cloudflare operations guides were unavailable. The sprint hook blocked MCP resource listing. I ran the project checks directly. No operational approval is claimed.",
      "The Critical-File Guard blocked removal of the temporary clone because it contains .npmrc. The clean clone and local run logs remain under /tmp/loc-005.nLcn6dgu."
    ],
    "summary": "LOC-005 gives getPlatformProxy its own local Worker name, withdrawn-cache-d1-helper, so ARCHIVE resolves PublicReader. The helper shares the archive's D1 configuration and persistence path. Only the approved setup hunk changed. Before the patch, node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs on 427ce1bdc582ec7f8037adadb75ee055a491f56d exited 1. AC-1 and AC-2 failed with HTTP 502 instead of 404, AC-3 counted 0 archive reads instead of 2, and AC-4 passed. Suite SHA-256 was 69b9fe689fa635a03b39b269695c6955bb363c16a11c381f3c9735bb6ba7bebc. Applying only the committed diff in the same detached clone fixed all three failures. For the negative check on the patched 427ce1bdc582ec7f8037adadb75ee055a491f56d, I deliberately cached withdrawn 404s in the disposable reader. The same command exited 1. Only AC-1 failed in inspect() at line 209 with edge 404 instead of null. AC-2, AC-3 and AC-4 passed. I reversed both temporary edits and verified the clone was clean.",
    "tests": [
      {
        "command": "corepack pnpm@9.15.4 install --offline --frozen-lockfile --ignore-scripts",
        "output": "Exit 0 in both checkouts. No downloads.",
        "result": "pass"
      },
      {
        "command": "node --test packages/web/e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "Pinned 427ce1bdc582ec7f8037adadb75ee055a491f56d plus the committed hunk exited 0. AC-1, AC-2, AC-3 and AC-4 passed. LOC-005 eef592c20dbabebd372711c7e0ef676a4b22fb7a exited 0. AC-1, AC-2, AC-3 and AC-4 passed. Both suite files had SHA-256 2b9b34c34694c2fa55261802e6283ff3cb341c237294af559fef802a7bdb01d7. All four builds ran serially with 3439, 3914, 5250 and 4450 MB available at start. No task Workers or .tmp/withdrawn-cache-* directories remained.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 -C packages/web exec biome check e2e/oc-links-open-on-cloud-archive/withdrawn-not-stored.test.mjs",
        "output": "Exit 0. Checked 1 file. No fixes applied.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "Exit 0. tsgo --noEmit also passed in the commit hook.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "Exit 0. Checked 1838 files. 739 warnings and 219 informational diagnostics.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "Exit 0. No boundary violations. Fallow skipped three parent-relative package entry points.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 -C packages/web exec vitest run --maxWorkers=1",
        "output": "Exit 0. 37 passed in 4 files.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run test:unit --maxWorkers=1",
        "output": "Exit 0. 819 passed, 31 skipped, 0 failed.",
        "result": "pass"
      },
      {
        "command": "git diff --stat 92b338b9dc00d132b6abff79957b4d60cf006020 eef592c20dbabebd372711c7e0ef676a4b22fb7a",
        "output": ".../withdrawn-not-stored.test.mjs | 12 +++++++++++-\n1 file changed, 11 insertions(+), 1 deletion(-)",
        "result": "pass"
      },
      {
        "command": "git diff --check 92b338b9dc00d132b6abff79957b4d60cf006020 eef592c20dbabebd372711c7e0ef676a4b22fb7a",
        "output": "Exit 0. The committed hunk also matched the task's permitted diff byte for byte.",
        "result": "pass"
      },
      {
        "command": "git status --short",
        "output": "Exit 0. Clean assigned worktree.",
        "result": "pass"
      }
    ]
  }
}
```
