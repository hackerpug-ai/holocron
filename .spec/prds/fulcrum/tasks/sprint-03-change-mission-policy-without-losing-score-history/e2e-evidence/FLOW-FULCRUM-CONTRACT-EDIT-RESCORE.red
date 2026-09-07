@@RUN-FLOW flow=FLOW-FULCRUM-CONTRACT-EDIT-RESCORE sprint=sprint-03-change-mission-policy-without-losing-score-history expect=red cmd_sha=e5ac0d7378857db97b0ba1f5a2340ae19abeca7e3cda0cac9e9ece262991a33f head=e389eb5aa211beeab9e8b81717a58fcf681f3d96+dirty at=2026-09-06T23:45:25Z@@
+ PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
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

[1m[46m RUN [49m[22m [36mv4.1.0 [39m[90m/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-03-change-mission-policy-without-losing-score-history/FUL-INFRA-010[39m

[31mNo test files found, exiting with code 1
[39m
[2mfilter: [22m[33mpackages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts[39m
[2mprojects: [22m[33mintegration[39m

[30m[45m integration [49m[39m 

[2minclude: [22m[33mpackages/platform/tests/integration/**/*.{test,spec}.{js,ts,tsx}[2m, [22mtests/integration/**/*.{test,spec}.{js,ts,tsx}[39m
[2mexclude:  [22m[33mnode_modules[2m, [22mdist[2m, [22m.expo[2m, [22mpackages/platform/tests/integration/db-migrate.test.ts[2m, [22mpackages/platform/tests/integration/jsonb-roundtrip.test.ts[2m, [22mpackages/platform/tests/integration/merges-collapsed.test.ts[2m, [22mpackages/platform/tests/integration/nonprod-namespace.test.ts[2m, [22mpackages/platform/tests/integration/prd-consistency.test.ts[2m, [22mpackages/platform/tests/integration/replication-ready.test.ts[2m, [22mpackages/platform/tests/integration/runner-status.test.ts[2m, [22mpackages/platform/tests/integration/status-check.test.ts[2m, [22mnode_modules[2m, [22mdist[2m, [22m.expo[2m, [22m**/node_modules/**[2m, [22m**/.git/**[39m

EXIT=1
@@GATE-EXIT=1@@
