@@RUN-FLOW flow=FLOW-FULCRUM-RESTART-RESUME sprint=sprint-02-wake-to-a-resilient-evidence-brief expect=red cmd_sha=e90cfcf554c77592ca73b171a3dcb506f1d798110fd1ae8ad6837e43eb493206 head=b2d9fd7ac4d55b53f9e16be4ae9ea6f8870fde2c+dirty at=2026-09-05T23:25:44Z@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-restart-recovery.test.ts -t "FLOW-FULCRUM-RESTART-RESUME"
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-02-wake-to-a-resilient-evidence-brief/FIX-FUL-INFRA-006-1[39m

[90mstdout[2m | packages/platform/tests/integration/fulcrum-restart-recovery.test.ts[2m > [22m[2mFLOW-FULCRUM-RESTART-RESUME: cycle in flight → crash seam → restart → resume from Postgres → exactly one final commit, brief, and linked dossier[2m > [22m[2mjourney: the restarted worker resumes the SAME run from Postgres alone, leaves exactly 1 final cycle commit, and the playback freshly rewrites .holocron/fulcrum/briefs/latest.md with exactly 1 readable linked dossier
[22m[39mFULCRUM_ASSERTION_COUNT {"title":"FLOW-FULCRUM-RESTART-RESUME: cycle in flight → crash seam → restart → resume from Postgres → exactly one final commit, brief, and linked dossier > journey: the restarted worker resumes the SAME run from Postgres alone, leaves exactly 1 final cycle commit, and the playback freshly rewrites .holocron/fulcrum/briefs/latest.md with exactly 1 readable linked dossier","assertionCalls":37}

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/fulcrum-restart-recovery.test.ts [2m([22m[2m4 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m3 skipped[39m[2m)[22m[33m 27074[2mms[22m[39m
[31m     [31m×[31m journey: the restarted worker resumes the SAME run from Postgres alone, leaves exactly 1 final cycle commit, and the playback freshly rewrites .holocron/fulcrum/briefs/latest.md with exactly 1 readable linked dossier[39m[33m 26345[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/fulcrum-restart-recovery.test.ts[2m > [22mFLOW-FULCRUM-RESTART-RESUME: cycle in flight → crash seam → restart → resume from Postgres → exactly one final commit, brief, and linked dossier[2m > [22mjourney: the restarted worker resumes the SAME run from Postgres alone, leaves exactly 1 final cycle commit, and the playback freshly rewrites .holocron/fulcrum/briefs/latest.md with exactly 1 readable linked dossier
[31m[1mAssertionError[22m: .holocron/fulcrum/briefs/latest.md was not rewritten by this playback (mtime 1788649153054026297 <= 1788649153054026297): expected false to be true // Object.is equality[39m

[32m- Expected[39m
[31m+ Received[39m

[32m- true[39m
[31m+ false[39m

[36m [2m❯[22m packages/platform/tests/integration/fulcrum-restart-recovery.test.ts:[2m931:9[22m[39m
    [90m929|[39m         latestAfter[33m![39m[33m.[39mmtimeNs [33m>[39m (latestBefore[33m?.[39mmtimeNs [33m??[39m [34m0n[39m)[33m,[39m
    [90m930|[39m         `.holocron/fulcrum/briefs/latest.md was not rewritten by this …
    [90m931|[39m       )[33m.[39m[34mtoBe[39m([35mtrue[39m)[33m;[39m
    [90m   |[39m         [31m^[39m
    [90m932|[39m       [35mconst[39m markdown [33m=[39m [34mreadFileSync[39m(latestPath[33m,[39m [32m'utf8'[39m)[33m;[39m
    [90m933|[39m       expect(markdown, 'the regenerated brief must name THIS journey m…

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m3 skipped[39m[90m (4)[39m
[2m   Start at [22m 17:25:45
[2m   Duration [22m 28.22s[2m (transform 317ms, setup 275ms, import 729ms, tests 27.07s, environment 0ms)[22m

@@GATE-EXIT=1@@
