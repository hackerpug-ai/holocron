# FIX-VERIFIER-MARKER — environment incidents during REGATE-002-R2

All incidents involve PEER agents working concurrently against the same shared
machine and the same shared `holocron_nonprod` database. Nothing in this task
wrote to the database; every response was wait-and-retry or move-ports.

1. **Transient fixture 404s (peer reseed).** Early probes of the origin
   (:24719 boot) observed `GET /article/share-e2e-figures` flip 200 → 404 → 200
   within seconds (origin request log lines at 10:48:28Z vs 10:48:32Z). The
   shared DB was being reseeded by a peer; documents vanished mid-reseed. The
   REGATE-002 evidence commit (46557659) documented the same class of churn
   ("peer seed churn on the shared nonprod DB").

2. **Private-port takeover.** After this agent stopped its origin on :24719, a
   peer agent's origin (bun pid 18949, started 04:55:15 local) bound :24719
   within seconds. A later runner attempt on the same port therefore ANSWERED —
   from a foreign stack. Since then every boot pid-verifies the listener
   (`lsof -t -iTCP:PORT` must equal the launched pid) and the final protocol
   moved to fresh ports (24917/24919) with busy-abort pre-flight.

3. **Background process reaped.** A pid-verified healthy origin (pid 42462) was
   found killed between health-check and case run (log ends at its own boot-era
   probe, no crash trace) — externally terminated during the peer storm.
   Mitigation: the final protocol runs the entire boot→verify→teardown cycle
   per case inside one runner invocation, minimizing the exposure window.

4. **Fixture content mutation mid-harvest (the big one).** During the first
   harvest attempt, `share-e2e-plain.content` was replaced by a peer with a
   hostile-XSS probe: `<script>alert("hostile-script")</script>` (492-byte body
   vs the canonical 80-byte one-liner). CASE-1 honestly died naming the exact
   fragment — the Worker body does not (and must not) carry raw hostile script
   bytes; the reader sanitizes. Archived under `incident-mutated-corpus-attempt/`
   (case outputs + that attempt's verification-summary.json). A 20-minute
   stability watcher (watch-and-harvest.sh) polled canonical signatures; the
   peer restored the canonical one-liner at ~11:37 local, and both the runner
   and the harvest of record ran in that canonical window.

## Why the record is trustworthy anyway
- The stack contract is unchanged: REAL workerd (vinext build of this worktree)
  + REAL platform origin + REAL holocron_nonprod + calibrated request-log
  channel; every listener pid-verified against the launched pid.
- Only CASE-1 depends on corpus content; CASE-2/3/4 are corpus-mutation-immune
  (404/status/request-accounting assertions only), and CASE-4's accepted-class
  origin-request assertions held under both corpus states.
- The canonical-corpus result was obtained twice independently (runner at
  11:07Z and 11:37Z; harvest of record at 11:38Z) with identical shapes.
