# Pair attempt 3 — fired in a FALSE quiet window (CPU load 8.49) that was actually a disk I/O storm
# Archived 2026-09-02T06:56:14Z; never overwritten.

## Signatures
- run-1 (06:49:05Z, seed gate 29.1s): 35 passed / 12 failed / 9 did-not-run — dominated by
  'Command failed: psql ...' (test-side DB reads failing under I/O contention); worker up
  throughout (0 connection-refused).
- run-2 (06:51:57Z, seed gate 13.0s): 54 passed / 2 failed — residual load family.
- Quiet-window verdict was CPU-only (uptime 8.49) — insufficient: macOS load average does not
  capture disk wait. iostat during the wait loop + after the pair: disk0 at 231.79 MB/s then
  38 MB/s (2s windows), load spiking 26.75. Cause: external bztransmit (Backblaze completesync,
  100% CPU since ~06:15Z) + spotlightknowledged + CodexBar + cmux + fseventsd.
- Lesson recorded: future windows require the multi-signal canary (bztransmit absent,
  disk <20MB/s sustained, psql canary <150ms, load <12).
