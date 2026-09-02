# REQ-3 attempt 0 — fail-closed on the exclusive nonprod DB lock (NOT a suite result)

Both initial driver invocations exited 4 in ~1s: "another run holds the
exclusive nonprod database lock". Holder identified via pg_locks:
  pid 90187 | application_name = e2e-web-harness (exclusive nonprod lock)
  client 127.0.0.1 | backend_start 2026-09-01 20:53:45-06
= a sibling e2e-web harness run (another worktree) was mid-flight. Per the
charter (never disturb operator/sibling services), these attempts were left
to fail closed, were re-keyed (never overwritten), and the REQ-3 runs were
retried only after the lock cleared.
