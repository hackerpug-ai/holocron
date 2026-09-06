@@RUN-FLOW flow=FLOW-FULCRUM-SINGLE-MINI-OUTAGE sprint=sprint-02-wake-to-a-resilient-evidence-brief expect=red cmd_sha=53bcad30663d553a5a0ddb8eae2328e01900b3c1b30179703672e021d49138a7 head=b2d9fd7ac4d55b53f9e16be4ae9ea6f8870fde2c+dirty at=2026-09-06T00:34:15Z@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/infer-degraded-transition.test.ts -t "FLOW-FULCRUM-SINGLE-MINI-OUTAGE"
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-02-wake-to-a-resilient-evidence-brief/FIX-FUL-INFRA-007-1[39m

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-degraded-transition.test.ts [2m([22m[2m3 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m2 skipped[39m[2m)[22m[33m 27800[2mms[22m[39m
[31m     [31m×[31m AC-1: the operator-stopped mini is the outage subject; a census-derived role keeps cycling; the outage is durably recorded; the real restore leg brings the mini back; the journey ends with a freshly regenerated brief[39m[33m 27798[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-degraded-transition.test.ts[2m > [22mFLOW-FULCRUM-SINGLE-MINI-OUTAGE (gate step 4): one-mini outage keeps cycles running and regenerates the daily brief[2m > [22mAC-1: the operator-stopped mini is the outage subject; a census-derived role keeps cycling; the outage is durably recorded; the real restore leg brings the mini back; the journey ends with a freshly regenerated brief
[31m[1mAssertionError[22m: brief regeneration leg missing: .holocron/fulcrum/briefs/latest.md was not rewritten by this playback: expected 1788649142686.7102 to be greater than 1788649142686.7102[39m
[36m [2m❯[22m packages/platform/tests/integration/service/infer-degraded-transition.test.ts:[2m682:11[22m[39m
    [90m680|[39m           briefAfter[33m.[39mmtimeMs[33m,[39m
    [90m681|[39m           'brief regeneration leg missing: .holocron/fulcrum/briefs/la…
    [90m682|[39m         )[33m.[39m[34mtoBeGreaterThan[39m(briefBefore[33m?.[39mmtimeMs [33m??[39m [34m0[39m)[33m;[39m
    [90m   |[39m           [31m^[39m
    [90m683|[39m       } [35mfinally[39m {
    [90m684|[39m         capture[33m.[39m[34mrestore[39m()[33m;[39m

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m2 skipped[39m[90m (3)[39m
[2m   Start at [22m 18:34:17
[2m   Duration [22m 28.34s[2m (transform 331ms, setup 276ms, import 146ms, tests 27.80s, environment 0ms)[22m

@@GATE-EXIT=1@@
