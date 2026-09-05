@@RUN-FLOW flow=FLOW-FULCRUM-DAILY-BRIEF sprint=sprint-02-wake-to-a-resilient-evidence-brief expect=red cmd_sha=fcb4b29c39f0e391201b727e0003da1d07744b4e05bf95660e89f7e0fb5777b9 head=92adafcbf776137b3355ee172d9a04e571d4598d+dirty at=2026-09-05T06:39:54Z@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t "FLOW-FULCRUM-DAILY-BRIEF"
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/FUL-PLAT-015[39m

[90mstdout[2m | packages/platform/tests/integration/fulcrum-daily-brief.test.ts[2m > [22m[2mFUL-PLAT-015: daily brief generation + touch-ceiling ack (real Postgres + real HTTP + real files)[2m > [22m[2mFLOW-FULCRUM-DAILY-BRIEF: holo fulcrum:brief writes .holocron/fulcrum/briefs/latest.md with all five sections, capped nominations, and a readable dossier link
[22m[39mFULCRUM_ASSERTION_COUNT {"title":"FUL-PLAT-015: daily brief generation + touch-ceiling ack (real Postgres + real HTTP + real files) > FLOW-FULCRUM-DAILY-BRIEF: holo fulcrum:brief writes .holocron/fulcrum/briefs/latest.md with all five sections, capped nominations, and a readable dossier link","assertionCalls":1}

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/fulcrum-daily-brief.test.ts [2m([22m[2m5 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m4 skipped[39m[2m)[22m[32m 8[2mms[22m[39m
[31m     [31m×[31m FLOW-FULCRUM-DAILY-BRIEF: holo fulcrum:brief writes .holocron/fulcrum/briefs/latest.md with all five sections, capped nominations, and a readable dossier link[39m[32m 6[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/fulcrum-daily-brief.test.ts[2m > [22mFUL-PLAT-015: daily brief generation + touch-ceiling ack (real Postgres + real HTTP + real files)[2m > [22mFLOW-FULCRUM-DAILY-BRIEF: holo fulcrum:brief writes .holocron/fulcrum/briefs/latest.md with all five sections, capped nominations, and a readable dossier link
[31m[1mAssertionError[22m: FUL-PLAT-015 brief-renderer module must exist before AC assertions: expected [ 'src/fulcrum/brief-renderer.ts' ] to deeply equal [][39m

[32m- Expected[39m
[31m+ Received[39m

[32m- [][39m
[31m+ [[39m
[31m+   "src/fulcrum/brief-renderer.ts",[39m
[31m+ ][39m

[36m [2m❯[22m requireBriefTree packages/platform/tests/integration/fulcrum-daily-brief.test.ts:[2m104:5[22m[39m
    [90m102|[39m     state[33m.[39mmissingModules[33m,[39m
    [90m103|[39m     'FUL-PLAT-015 brief-renderer module must exist before AC assertion…
    [90m104|[39m   )[33m.[39m[34mtoEqual[39m([])[33m;[39m
    [90m   |[39m     [31m^[39m
    [90m105|[39m }
    [90m106|[39m
[90m [2m❯[22m packages/platform/tests/integration/fulcrum-daily-brief.test.ts:[2m599:5[22m[39m

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m4 skipped[39m[90m (5)[39m
[2m   Start at [22m 00:39:55
[2m   Duration [22m 564ms[2m (transform 167ms, setup 121ms, import 363ms, tests 8ms, environment 0ms)[22m

@@GATE-EXIT=1@@
