# Cycle 2 evidence notes

- `ac6.log` — AC-6 GREEN, competing `com.justnr.litellm-router` LaunchAgent
  temporarily unloaded per `00-disclosed-launchagent-unload.log` (disclosed,
  not silent) and reloaded/verified in `01-disclosed-launchagent-restore.log`.
- `ac1-4-regression.log`, `ac5-regression.log` — AC-1..AC-5 re-run
  individually post-fix, all pass (no regression from the router-fixture
  change).
- A `full-suite.log` capture was discarded: it came from two concurrent
  `vitest run` invocations racing on the same Postgres/router resources
  (self-inflicted tooling mistake, not a fixture defect) — replaced by the
  clean per-AC runs above.
