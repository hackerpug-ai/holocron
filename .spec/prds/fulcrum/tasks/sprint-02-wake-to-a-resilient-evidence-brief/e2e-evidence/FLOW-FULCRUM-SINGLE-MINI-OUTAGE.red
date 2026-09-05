@@RUN-FLOW flow=FLOW-FULCRUM-SINGLE-MINI-OUTAGE sprint=sprint-02-wake-to-a-resilient-evidence-brief expect=red cmd_sha=53bcad30663d553a5a0ddb8eae2328e01900b3c1b30179703672e021d49138a7 head=3ee9e361c2a591eb786851df5068fcf4eb86b2f0+dirty at=2026-09-05T05:58:06Z@@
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/FUL-INFRA-007[39m

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-degraded-transition.test.ts [2m([22m[2m3 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m2 skipped[39m[2m)[22m[33m 747[2mms[22m[39m
[31m     [31m×[31m AC-1: one stopped node yields exactly 1 surviving mini; a real cycle still runs; the requested role string never changes; router headers name a live backend[39m[33m 746[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-degraded-transition.test.ts[2m > [22mFLOW-FULCRUM-SINGLE-MINI-OUTAGE (gate step 4): one-mini outage keeps cycles running on the surviving mini[2m > [22mAC-1: one stopped node yields exactly 1 surviving mini; a real cycle still runs; the requested role string never changes; router headers name a live backend
[31m[1mTypeError[22m: probeRoleBackends is not a function[39m
[36m [2m❯[22m packages/platform/tests/integration/service/infer-degraded-transition.test.ts:[2m170:30[22m[39m
    [90m168|[39m
    [90m169|[39m         // 1. Real availability census over GET /model/info + per-back…
    [90m170|[39m         [35mconst[39m census [33m=[39m [35mawait[39m [34mprobeRoleBackends[39m([32m'divergent'[39m)[33m;[39m
    [90m   |[39m                              [31m^[39m
    [90m171|[39m         [34mexpect[39m(census[33m.[39mrole)[33m.[39m[34mtoBe[39m([32m'divergent'[39m)[33m;[39m
    [90m172|[39m         const minis = census.backends.filter((backend: BackendProvenan…

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m2 skipped[39m[90m (3)[39m
[2m   Start at [22m 23:58:06
[2m   Duration [22m 962ms[2m (transform 192ms, setup 131ms, import 19ms, tests 747ms, environment 0ms)[22m

@@GATE-EXIT=1@@
