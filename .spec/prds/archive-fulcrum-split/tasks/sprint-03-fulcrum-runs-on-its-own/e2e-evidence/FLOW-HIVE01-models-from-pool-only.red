@@RUN-FLOW flow=FLOW-HIVE01-models-from-pool-only sprint=sprint-03-fulcrum-runs-on-its-own expect=red cmd_sha=c21f6686be270d96dac0e70b08c9356e27e6fe55737a1a6c7e49df8b0d20c2eb head=52d2dfaae4ea50806414c140205f9ecb1f08b6fd at=2026-11-06T04:50:14Z timeout=1800s(--timeout)@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t "FLOW-HIVE01-models-from-pool-only"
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-03-fulcrum-runs-on-its-own/HIVE-005[39m

HIVE-005 observation {"case":"one armed","runId":"rb4eb59163050","decoyUnit":"fulcrum-decoy-rb4eb59163050.service","headerEndpoint":"http://127.0.0.1:4545/v1","mappedTo":"kamino","hostNodeId":"kamino","pool":["inference1","inference2"]}
HIVE-005 observation {"case":"one run","runId":"rb4eb59163050","status":2,"stdout":["  --restart-probe        (deploy:verify) SIGKILL PID-1 + durable sentinel proof","  --negative-controls    (deploy:verify) reject loopback/in-process/stale/mismatched/missing identity","  --mcp-discovery        (deploy:verify) initialize + tools/list only (never tools/call)","  --portable             (deploy:verify) receipt-driven private Serve verification (IMP-AC-14)","  --peer-receipt <path>  (deploy:verify) redacted second-device peer receipt (IMP-AC-5/18/19)","  -h, --help            Show help"],"stderr":["unknown command: hive"]}
[cleanup] fulcrum-decoy-rb4eb59163050.service: inactive
 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/hive/models-from-pool.test.ts [2m([22m[2m3 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m2 skipped[39m[2m)[22m[33m 243678[2mms[22m[39m
[31m     [31m×[31m FLOW-HIVE01-models-from-pool-only — with a working wrong route open on the host, the run’s rows and its delivery all name a pool machine and the decoy logs only the test’s own arming request[39m[33m 234724[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/hive/models-from-pool.test.ts[2m > [22mHIVE-005 — a hive run dials its host’s router by role and names the machine that served it[2m > [22mFLOW-HIVE01-models-from-pool-only — with a working wrong route open on the host, the run’s rows and its delivery all name a pool machine and the decoy logs only the test’s own arming request
[31m[1mAssertionError[22m: holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?': exit 2: unknown command: hive: expected 2 to be +0 // Object.is equality[39m

[32m- Expected[39m
[31m+ Received[39m

[32m- 0[39m
[31m+ 2[39m

[36m [2m❯[22m packages/platform/tests/integration/hive/models-from-pool.test.ts:[2m367:66[22m[39m
    [90m365|[39m       stderr[33m:[39m run[33m.[39mstderr[33m.[39m[34mtrim[39m()[33m.[39m[34msplit[39m([32m'\n'[39m)[33m.[39m[34mslice[39m([33m-[39m[34m6[39m)[33m,[39m
    [90m366|[39m     })[33m;[39m
    [90m367|[39m     expect(run.status, `holo hive run '${TOPIC}': ${text(run)}`).toBe(…
    [90m   |[39m                                                                  [31m^[39m
    [90m368|[39m
    [90m369|[39m     // The world holds exactly one mission run; its id is the run thes…

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m2 skipped[39m[90m (3)[39m
[2m   Start at [22m 21:50:15
[2m   Duration [22m 244.18s[2m (transform 211ms, setup 227ms, import 164ms, tests 243.68s, environment 0ms)[22m

@@GATE-EXIT=1@@
