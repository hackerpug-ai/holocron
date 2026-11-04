@@RUN-FLOW flow=FLOW-RETR02-surviving-tools-same-name sprint=sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door expect=red cmd_sha=a3bf9a1b1707a5d687d6a719e51a27c58a74c6c9f651feefa4008a02d47845aa head=d3be1ddbf0a9f274db137dcab7306bedec6493db+dirty at=2026-11-04T16:19:23Z timeout=900s(default)@@
+ pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/TOOL-002/packages/archive[39m

[TOOL-002] service real archive Worker on wrangler dev (workerd) at http://127.0.0.1:8791/mcp
[TOOL-002] service local D1 persist-to /Users/justinrich/.cache/agent-scratch/holocron-archive-hPCZhH
[TOOL-002] service preview Vectorize index holocron-archive-passages-preview
[TOOL-002] wrangler ⛅️ wrangler 4.127.1 (update available 4.157.0) | ───────────────────────────────────────────────
[TOOL-002] embedding jobs settled for 76ab1913-8099-4d88-bace-281d31423895 [{"documentRevision":1,"status":"complete"}]
[TOOL-002] embedding jobs settled for 2c809c7f-c372-4439-96b8-567b6b84c422 [{"documentRevision":1,"status":"complete"}]
[TOOL-002] Long target passages 4
[TOOL-002] tools/list count 48
 [31m❯[39m tests/sprint-02/door-surviving-tools.test.ts [2m([22m[2m2 tests[22m[2m | [22m[31m1 failed[39m[2m | [22m[33m1 skipped[39m[2m)[22m[33m 18722[2mms[22m[39m
[31m     [31m×[31m FLOW-RETR02-surviving-tools-same-name answers all 13 surviving names in the pre-split shape on a client that listed them[39m[33m 18720[2mms[22m[39m

[31m⎯⎯⎯⎯⎯⎯⎯[39m[1m[41m Failed Tests 1 [49m[22m[31m⎯⎯⎯⎯⎯⎯⎯[39m

[41m[1m FAIL [22m[49m tests/sprint-02/door-surviving-tools.test.ts[2m > [22mTOOL-002 — the surviving tools answer by their pre-split names[2m > [22mFLOW-RETR02-surviving-tools-same-name answers all 13 surviving names in the pre-split shape on a client that listed them
[31m[1mAssertionError[22m: tools/list names search_vector: expected [ 'add_improvement', …(47) ] to include 'search_vector'[39m
[36m [2m❯[22m tests/sprint-02/door-surviving-tools.test.ts:[2m639:61[22m[39m
    [90m637|[39m           [34mobserve[39m([32m'TOOL-002'[39m[33m,[39m [32m'tools/list count'[39m[33m,[39m readerNames[33m.[39mlength)[33m;[39m
    [90m638|[39m           [35mfor[39m ([35mconst[39m name [35mof[39m [33mSURVIVING_NAMES[39m) {
    [90m639|[39m             expect(readerNames, `tools/list names ${name}`).toContain(…
    [90m   |[39m                                                             [31m^[39m
    [90m640|[39m           }
    [90m641|[39m           expect(readerNames.length, 'tools/list holds 50 names').toBe…

[31m[2m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯[22m[39m


[2m Test Files [22m [1m[31m1 failed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[31m1 failed[39m[22m[2m | [22m[33m1 skipped[39m[90m (2)[39m
[2m   Start at [22m 09:19:25
[2m   Duration [22m 19.41s[2m (transform 170ms, setup 0ms, import 545ms, tests 18.72s, environment 0ms)[22m

@@GATE-EXIT=1@@
