# Runs 1-2 (pre HOLO_E2E_ORIGIN_BASE_URL fix) — RED, 14-15 deterministic failures

passed=30 failed=14 (run-1) / passed=29 failed=15 (run-2). Every failure
reduces to ONE cause: the seed bakes absolute origin-route figure URLs with
HOLO_E2E_ORIGIN_BASE_URL, whose DEFAULT is http://127.0.0.1:4111 — the
operator's primary-checkout origin, not this run's private origin. On
private-port runs the two absolute-src images load from the foreign server
and 500 (deterministic). Failure set: figure AC-1 (broken=2 absolute),
figure AC-3 (poll {broken:1,loaded:4} confounded by the 2 permanently-broken
absolute images), figure AC-4 (clientErrors 500s), golden AC-1 (absolute 0/2),
golden AC-2/AC-3/AC-4 (absolute wait/URL expectations). The convoy fix
itself worked — 30 tests that convoy-timeouted in REGATE now pass, both runs
completed their full suite in ~2m, and the mutex waits stayed tiny.

Fix: harness Gate 3 now seeds with HOLO_E2E_ORIGIN_BASE_URL=<E2E_ORIGIN_URL>.
