# Monitor verification at e2979a1e7d4a

**VERIFIED FAIL · 10 of 11 steps passed.** The [independent judge](judge/run.jsonl) rejected the evidence for the final Mac check. [Recomputation](gate-verification.json) confirmed the failure with no discrepancies. The [service check](check.log) exited 0. No holdouts were selected.

## V-3 · First contact failed on evidence

I reused a [Mac reading](S11.log) taken at 19:08 UTC from `20a699a56b56`. The current plan was frozen at 22:20 UTC for `e2979a1e7d4a`. The earlier reading met every health threshold. It cannot establish current health for this candidate. The judge reported no product failures. The failure belongs to the check.

After freezing the plan, run the status command on the operator Mac from the exact candidate using the existing operator configuration. Record the revision, time, output and exit between identity captures. Never reuse an older first-contact capture on resume.

## What this means for you

The monitor distinguished reader failures from archive door failures. On the throwaway Cloudflare stack each incident generated one alert in about a minute, followed by one recovery. All 93 samples retained the reader marker. A single failed probe raised no alert. The failed gate blocks release. No deployment was attempted.

The shared outcome `oc-updates-and-trouble` remains landed. Both Archive and Web still need verified revisions covering the same landing. The owner-supervised production drill and next-day heartbeat observation on the Mac and phone remain open. There are no open red-hat notes, excluded promises, previously broken promises or fixes from this run.

## First contact

At 19:08 UTC on December 28 the [operator Mac](S11.log) reported both probes healthy, a 17-second-old last probe and a four-hour-old heartbeat. All 60 probes in the previous 30 minutes succeeded. The command printed `monitor alive` and exited 0.

## Evidence

| Step | Observation |
| --- | --- |
| [1](S1.log) | The driver listed all four features and previewed the candidate without starting a process. |
| [2](S2.log) | Launch and doctor identified the same private run. Cleanup left no running processes and preserved the evidence. |
| [3](S3.log) | Repeated page failures alerted once. A refused notification retried, while the deliberately faulty version dropped the retry. |
| [4](S4.log) | Door-only and combined incidents remained distinguishable across restarts. |
| [5](S5.log) | The heartbeat counts matched D1. A rejected delivery did not count as successful. |
| [6](S6.log) | The status command distinguished a healthy, stale and unconfigured watch and rejected invalid input. |
| [7](S7.log) | A watch without a heartbeat went silent at 48 hours. An overdue heartbeat or unreadable store could not produce a healthy verdict. |
| [8](S8.log) | The readiness check refused the unverified candidate. No release was sent. |
| [9](S9.log) | The original version served all traffic during the refused update. Page and door alerts arrived after 60.164 and 60.101 seconds. |
| [10](S10.log) | All 16 surviving names answered, two moved names pointed to hybrid search and 40 retired names reported retirement. The revoked client received a named refusal after 0.631 seconds and again after recovery. |
| [11](S11.log) | **Failed.** The healthy reading predates this run and names another checkout. |

The [continuity record](continuity.json) binds the earlier observations and retained check to this candidate. The [hosted supplement](hosted/notes.md) describes the replacement archive, the three initial routing errors, the direct vector input, usage estimate and [cleanup](hosted/cleanup.json). Fifteen hosted calls succeeded. The remaining name, `share_document`, returned the expected `NOT_FOUND` for a missing document. The successful share was observed only in the earlier local fixture. Both hosted documents remained private.

The first recomputation used the times of the original observations for the judge’s later read-backs. The final calculation keeps both sets of timestamps separately and verifies byte equality. The [judge response](judge-response.json) and its ledger are unchanged. No step was repeated after the decision.

The commit formatter changes JSON whitespace. [Original result bytes](original-bytes/result.json.raw), [claim bytes](original-bytes/claims.json.raw) and [gate calculation](original-bytes/gate-verification.json.raw) preserve the inputs to the recorded hashes. The judge plan, ledger and captures are byte-identical to the originals.
