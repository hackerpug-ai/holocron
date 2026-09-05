@@RUN-FLOW flow=FLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD sprint=sprint-02-wake-to-a-resilient-evidence-brief expect=red cmd_sha=c72d6417ab19cf591046a016e450cc0be3fa5178cdf50e137b44a66ba7c6de22 head=3ee9e361c2a591eb786851df5068fcf4eb86b2f0+dirty at=2026-09-05T05:58:07Z@@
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/FUL-INFRA-007[39m

[90mstdout[2m | packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22m[2mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22m[2mAC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution
[22m[39mLocal fleet unavailable — running in reduced mode
degraded-state=surface-unavailable degradationAction=surface-unavailable role=divergent endpoint=http://127.0.0.1:1

[90mstdout[2m | packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22m[2mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22m[2mAC-2 negative control: fixture re-enables cloud fallback — the disabled assertion no longer holds
[22m[39mLocal fleet unavailable — running in reduced mode
degraded-state=surface-unavailable degradationAction=surface-unavailable role=divergent endpoint=http://127.0.0.1:1

 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts [2m([22m[2m6 tests[22m[2m | [22m[31m2 failed[39m[2m | [22m[33m4 skipped[39m[2m)[22m[33m 433[2mms[22m[39m
[31m     [31m×[31m AC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution[39m[33m 406[2mms[22m[39m
[31m     [31m×[31m AC-2 negative control: fixture re-enables cloud fallback — the disabled assertion no longer holds[39m[32m 25[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 2 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22mAC-2: two stopped nodes yield mode:reduced or mode:skipped; state contains Cloud fallback: disabled; network capture holds 0 cloud requests; no cross-role substitution
[31m[1mAssertionError[22m: expected [ 'reduced', 'skipped' ] to include undefined[39m
[36m [2m❯[22m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts:[2m354:42[22m[39m
    [90m352|[39m           expect(r.degradation.role).toBe(role); // requested role nev…
    [90m353|[39m           [34mexpect[39m(r[33m.[39mdegradation[33m.[39mallowCloud)[33m.[39m[34mtoBe[39m([35mfalse[39m)[33m;[39m
    [90m354|[39m           [34mexpect[39m([[32m'reduced'[39m[33m,[39m [32m'skipped'[39m])[33m.[39m[34mtoContain[39m(r[33m.[39mdegradation[33m.[39mmode)[33m;[39m
    [90m   |[39m                                          [31m^[39m
    [90m355|[39m           degradations[33m.[39m[34mpush[39m(r[33m.[39mdegradation [35mas[39m [33mRecord[39m[33m<[39mstring[33m,[39m unknown[33m>[39m)[33m;[39m
    [90m356|[39m         }

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯[22m[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts[2m > [22mFLOW-FULCRUM-BOTH-MINI-OUTAGE-NO-CLOUD (gate step 5): both minis out with cloud fallback off[2m > [22mAC-2 negative control: fixture re-enables cloud fallback — the disabled assertion no longer holds
[31m[1mAssertionError[22m: expected undefined to be 'enabled' // Object.is equality[39m

[32m- Expected:[39m
"enabled"

[31m+ Received:[39m
undefined

[36m [2m❯[22m packages/platform/tests/integration/service/infer-red-degraded-no-cloud.test.ts:[2m441:45[22m[39m
    [90m439|[39m         [34mexpect[39m(r[33m.[39mok)[33m.[39m[34mtoBe[39m([35mfalse[39m)[33m;[39m
    [90m440|[39m         [35mif[39m (r[33m.[39mok) [35mthrow[39m [35mnew[39m [33mError[39m([32m'expected degradation'[39m)[33m;[39m
    [90m441|[39m         [34mexpect[39m(r[33m.[39mdegradation[33m.[39mcloudFallback)[33m.[39m[34mtoBe[39m([32m'enabled'[39m)[33m;[39m
    [90m   |[39m                                             [31m^[39m
    [90m442|[39m         [35mconst[39m roleState [33m=[39m [35mawait[39m controller[33m.[39m[34mgetRoleState[39m([32m'divergent'[39m)[33m;[39m
    [90m443|[39m         expect(roleState?.message).toContain('Cloud fallback: enabled'…

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m2 failed[39m[22m[2m | [22m[33m4 skipped[39m[90m (6)[39m
[2m   Start at [22m 23:58:08
[2m   Duration [22m 612ms[2m (transform 167ms, setup 100ms, import 17ms, tests 433ms, environment 0ms)[22m

@@GATE-EXIT=1@@
