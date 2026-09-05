@@RUN-FLOW flow=FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD sprint=sprint-02-wake-to-a-resilient-evidence-brief expect=red cmd_sha=c72d6417ab19cf591046a016e450cc0be3fa5178cdf50e137b44a66ba7c6de22 head=b2d9fd7ac4d55b53f9e16be4ae9ea6f8870fde2c+dirty at=2026-09-05T23:18:53Z@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts -t "FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD"
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - `__dirname` (vitest.config.ts:35:49). Use `import.meta.dirname` instead
  - import "./vitest.workspace" without a file extension (vitest.config.ts:5:26). Add the file extension
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-02-wake-to-a-resilient-evidence-brief/FIX-FUL-INFRA-007-2[39m

[90mstdout[2m | packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22m[2mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22m[2mAC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution; journey ends with the real brief regeneration leg (fresh latest.md)
[22m[39mLocal fleet unavailable — running in reduced mode
degraded-state=surface-unavailable degradationAction=surface-unavailable role=divergent endpoint=http://127.0.0.1:1

[90mstdout[2m | packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22m[2mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22m[2mAC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution; journey ends with the real brief regeneration leg (fresh latest.md)
[22m[39mLocal fleet unavailable — running in reduced mode
degraded-state=surface-unavailable degradationAction=surface-unavailable role=convergent endpoint=http://127.0.0.1:1

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts [2m([22m[2m6 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m4 skipped[39m[2m)[22m[33m 2237[2mms[22m[39m
[31m     [31m×[31m AC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution; journey ends with the real brief regeneration leg (fresh latest.md)[39m[33m 2050[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22mAC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution; journey ends with the real brief regeneration leg (fresh latest.md)
[31m[1mAssertionError[22m: brief regeneration leg missing: .holocron/fulcrum/briefs/latest.md was not rewritten by this playback: expected 1788649148687.2502 to be greater than 1788649148687.2502[39m
[36m [2m❯[22m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts:[2m421:11[22m[39m
    [90m419|[39m           briefAfter[33m.[39mmtimeMs[33m,[39m
    [90m420|[39m           'brief regeneration leg missing: .holocron/fulcrum/briefs/la…
    [90m421|[39m         )[33m.[39m[34mtoBeGreaterThan[39m(briefBefore[33m?.[39mmtimeMs [33m??[39m [34m0[39m)[33m;[39m
    [90m   |[39m           [31m^[39m
    [90m422|[39m         [35mconst[39m briefMarkdown [33m=[39m [34mreadFileSync[39m(latestPath[33m,[39m [32m'utf8'[39m)[33m;[39m
    [90m423|[39m         // The degraded vocabulary the surfaces render: the literal cl…

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[1m[32m1 passed[39m[22m[2m | [22m[33m4 skipped[39m[90m (6)[39m
[2m   Start at [22m 17:18:54
[2m   Duration [22m 2.65s[2m (transform 411ms, setup 257ms, import 35ms, tests 2.24s, environment 0ms)[22m

@@GATE-EXIT=1@@
