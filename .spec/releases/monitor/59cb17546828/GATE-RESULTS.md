# Monitor verification at 59cb17546828

**VERIFIED PASS**. The [independent judge](judge/run.jsonl) passed all 11 steps. [Recomputation](gate-verification.json) confirmed them with no discrepancies. The [workerd check](check.log) passed. No holdouts were selected.

## First contact

At 23:34 UTC on December 28, the [operator Mac](S11.log) read the existing watch from the clean candidate checkout. Both targets reported ok. All 60 probes in the previous 30 minutes succeeded, the last probe was 19 seconds old and the heartbeat was about eight hours old. The command printed `monitor alive` and exited 0. The [before](identity/step11.acceptance.before.json) and [after](identity/step11.acceptance.after.json) records bind this new reading to the candidate. It describes the watch serving at the time.

## What this means for you

The isolated reader kept its marker in all 103 samples during a refused archive update. A single wrong page produced no alert. Sustained wrong content and a separate archive door interruption each produced one alert and one recovery. The independent receiver saw the alerts 60.966 and 60.599 seconds after the first failing probes. [Both](cleanup.json) [environments](hosted/cleanup.json) were removed.

The shared outcome `oc-updates-and-trouble` remains landed until Archive and Web also cover the landing and the operator completes the supervised production drill and next-day heartbeat observation on Mac and phone. There are no open red-hat notes, excluded promises or previously broken promises. No product fixes landed in this run.

## Evidence

| Step | Observation |
| --- | --- |
| [1](S1.log) | Four features and a dry run with no processes. |
| [2](S2.log) | The private instance matched the candidate. Cleanup preserved evidence and left no processes. |
| [3](S3.log) | Page failures produced separate incidents. The normal watch retried refused notifications and the injected fault lost that retry. |
| [4](S4.log) | Door and page failures were distinguishable across a restart. |
| [5](S5.log) | The heartbeat reported the database counts. A refused delivery did not count as successful. |
| [6](S6.log) | The status reader handled relative paths, rejected invalid arguments and distinguished stale and unconfigured watches. |
| [7](S7.log) | No heartbeat at 48 hours, an overdue heartbeat and an unreadable store each produced a silent verdict. |
| [8](S8.log) | The release tool refused the unverified candidate. No dispatch took place during the check. |
| [9](S9.log) | The original version served all traffic while the candidate was refused. The watch probed both targets 11 times each. |
| [10](S10.log) | All 16 surviving tool names answered on the isolated archive. Two moved names pointed to hybrid search and 40 retired names reported retirement. A revoked client received an actionable refusal within 0.716 seconds and remained refused after recovery. |
| [11](S11.log) | The fresh read on the Mac passed all five health thresholds. |

The [hosted calls](hosted/calls.jsonl) used synthetic documents. The share request used an absent ID and returned NOT_FOUND. No public share was created by that call. A 1,024-dimensional unit vector tested direct retrieval when the embedding API was unavailable. Two embedding jobs completed and the last index read reported one vector. This checks tool responses and does not certify indexing latency or search quality.

The initial [setup attempt](setup-refusal.log) lacked Cloudflare authorization and ran no tests. The configured preview run issued and revoked its temporary client. The first Linux transport passed no input to the container. After enabling standard input, all seven local steps produced fresh logs. The prior failed Mac reading was excluded.
