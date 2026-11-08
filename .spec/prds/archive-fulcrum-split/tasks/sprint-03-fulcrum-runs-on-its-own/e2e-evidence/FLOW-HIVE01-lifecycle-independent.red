@@RUN-FLOW flow=FLOW-HIVE01-lifecycle-independent sprint=sprint-03-fulcrum-runs-on-its-own expect=red cmd_sha=0d203a20a68549bf3939bed5974473a692a240ff5d640b76f76124eefaed13f0 head=6cd41e854640c11789b1dbbc541b122a4add6cda+dirty at=2026-11-07T19:58:42Z timeout=3600s(--timeout)@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t "FLOW-HIVE01-lifecycle-independent"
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-03-fulcrum-runs-on-its-own/HIVE-008[39m

HIVE008 observation {"case":"FLOW-HIVE01-lifecycle-independent","host":"kamino","world":"r048a5dde1ad6","corpus":{"sources":5,"domained":2,"corpusSources":3,"passages":3,"embedded":3,"processed":3},"runAttempts":[{"attempt":1,"status":0,"runStatus":"finished","error":null,"stderr":"holo hive: run cfc6f5be-34af-4ff5-9477-7d7326783c20 started on kamino; waiting for it to finish (Ctrl-C stops the waiting, not the run)"}],"deliveryId":"08955d51-9cc7-47e9-b0be-60d7bb69030c","pidBefore":"1312373","pidAfter":1316022,"statusBefore":{"state":"idle","version":"r048a5dde1ad6-a","router":"ready"},"statusAfterStop":{"state":"stopped","pid":null,"router":"ready","roles":{"divergent":true,"convergent":true,"embed":true},"unit":"disabled"},"stopLine":"stopped hive on kamino; the unit is disabled until holo hive start","releaseLine":"released r048a5dde1ad6-b to kamino","startLine":"started hive on kamino (pid 1316022, version r048a5dde1ad6-b)","statusAfterStart":{"state":"idle","version":"r048a5dde1ad6-b","router":"ready"},"deliveriesBefore":{"waiting":1,"deliveryId":"08955d51-9cc7-47e9-b0be-60d7bb69030c"},"deliveriesAfter":{"waiting":1,"deliveryId":"08955d51-9cc7-47e9-b0be-60d7bb69030c"},"hiveEnvUnchanged":true,"waitedForVersionMs":1089,"tracedFiles":["release.1","release.10","release.11","release.12","release.13","release.14","release.15","release.16","release.17","release.18","release.19","release.2","release.20","release.21","release.22","release.23","release.24","release.25","release.26","release.27","release.28","release.29","release.3","release.30","release.31","release.32","release.33","release.34","release.35","release.36","release.37","release.38","release.39","release.4","release.40","release.41","release.42","release.43","release.44","release.45","release.46","release.47","release.48","release.49","release.5","release.50","release.51","release.52","release.53","release.54","release.55","release.56","release.57","release.58","release.59","release.6","release.60","release.61","release.62","release.63","release.64","release.65","release.66","release.67","release.68","release.69","release.7","release.70","release.71","release.72","release.73","release.74","release.75","release.76","release.77","release.78","release.79","release.8","release.80","release.9","start.1","stop.1"],"tracedAddresses":["127.0.0.1"],"profileProof":"errno 1 Operation not permitted","controlTrace":"control.1","controlOutside":["5.161.200.241"],"unitsAfterStart":"enabled","sandboxRefusals":[]}
 [31m❯[39m [30m[45m integration [49m[39m packages/platform/tests/integration/hive/lifecycle.test.ts [2m([22m[2m6 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m5 skipped[39m[2m)[22m[33m 323181[2mms[22m[39m
[31m     [31m×[31m FLOW-HIVE01-lifecycle-independent — stop, update and start act only on the hive’s own unit, and the waiting delivery stays[39m[33m 323174[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m [30m[45m integration [49m[39m packages/platform/tests/integration/hive/lifecycle.test.ts[2m > [22mHIVE-008 — the hive runs under its own systemd user unit, and a stop holds[2m > [22mFLOW-HIVE01-lifecycle-independent — stop, update and start act only on the hive’s own unit, and the waiting delivery stays
[31m[1mAssertionError[22m: the flow's declared artifact was not written: /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-03-fulcrum-runs-on-its-own/HIVE-008/.tmp/sprint-03-fulcrum-runs-on-its-own/e2e-evidence/FLOW-HIVE01-lifecycle-independent.json: expected false to be true // Object.is equality[39m

[32m- Expected[39m
[31m+ Received[39m

[32m- true[39m
[31m+ false[39m

[36m [2m❯[22m readFlowArtifact packages/platform/tests/integration/hive/lifecycle.test.ts:[2m180:5[22m[39m
    [90m178|[39m     [34mexistsSync[39m([33mFLOW_ARTIFACT[39m)[33m,[39m
    [90m179|[39m     [32m`the flow's declared artifact was not written: [39m[36m${[39m[33mFLOW_ARTIFACT[39m[36m}[39m[32m`[39m
    [90m180|[39m   )[33m.[39m[34mtoBe[39m([35mtrue[39m)[33m;[39m
    [90m   |[39m     [31m^[39m
    [90m181|[39m   return JSON.parse(readFileSync(FLOW_ARTIFACT, 'utf8')) as Observatio…
    [90m182|[39m }
[90m [2m❯[22m packages/platform/tests/integration/hive/lifecycle.test.ts:[2m1321:24[22m[39m

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m5 skipped[39m[90m (6)[39m
[2m   Start at [22m 12:58:42
[2m   Duration [22m 323.40s[2m (transform 68ms, setup 126ms, import 28ms, tests 323.18s, environment 0ms)[22m

@@GATE-EXIT=1@@
