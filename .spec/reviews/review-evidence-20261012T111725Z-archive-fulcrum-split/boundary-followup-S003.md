# S-003 targeted adjudication follow-up

Scope: S-003 only, source-only. Initial `boundary-review.md` remains unchanged. Candidate remains HEAD `26587f32344cbf793aad772efddf3b6606443529`; scoped Git diff is empty.

## Disposition

The original claim that the holdout **requires rejection of an already-admitted delivery and the pre-delivery document count** is **not established**. Withdraw that stronger policy-contradiction interpretation. Retain only an ambiguous in-flight/replay oracle and undefined orphan-cleanup observation boundary.

The next-request revocation contract itself is coherent and adequately planned. S-003 alone does not justify failing UC-CLIENT-01/AC4. Its remaining concern is test-contract clarity, not a demonstrated authorization failure.

## Decisive source reading

- `.spec/scenarios/uc-client-01/FLOW-CLIENT01-revoked-mid-write.scenario.md:11` titles the scenario **Revoked replay leaves no partial write**.
- Its `:13` says: revoke while a delivery is in flight, then replay; the door refuses; document count is exactly what it was; no partial row/no orphan figure objects. It does **not** identify when that count was captured, require the first call to fail, or say that the count is the pre-delivery count. The original review supplied that timing assumption; the source does not establish it.
- A compatible reading exists: an admitted first call completes whole; its settled document count is recorded; the next request using the revoked key is refused with no additional rows or objects. That satisfies `.spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:35-36` and `09-capability-chains.md:37-41` (immediate on next request).
- `.spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md:69` also tests a replay after revocation within 60 seconds, rather than cancellation of an admitted call.
- `09-capability-chains.md:27` allows invisible orphan R2 objects from a **failed commit** and eventual janitor cleanup. The sidecar does not say whether its no-orphan observation concerns only the rejected replay, both requests, or the state after cleanup. A successful admitted call creates no failed-commit orphan, so these passages do not necessarily conflict.

## Narrow retained claim

**Severity:** MEDIUM, planning oracle ambiguity that can cause inconsistent acceptance gates; no stronger production revocation policy is demanded.

**Validation:** source-traced, HIGH confidence that the scenario omits its count baseline and object-observation scope/time. Runtime behavior is unverified; this is not a demonstrated policy violation.

**Trigger:** A valid delivery overlaps revocation. The implementation finishes the admitted call, rejects the replay, and may perform failed-staging cleanup asynchronously. Different test authors can choose pre-delivery, pre-replay, or post-cleanup snapshots and grade the same behavior differently.

**Path-bearing repair:** Clarify `.spec/scenarios/uc-client-01/FLOW-CLIENT01-revoked-mid-write.scenario.md`: identify the first call's permitted outcome under the existing next-request rule, capture count/object state after that call settles and before the rejected replay, and compare afterward. Assert that the rejected replay introduces no new state. If failed-commit cleanup is exercised, name its observation scope and a bounded cleanup condition separately in `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md`. No mandatory in-flight cancellation or zero-transient-orphan policy should be inferred.

**Discriminating future check:** On a disposable real D1/R2 stack, pause after first-call authentication, revoke, resume and await the allowed whole outcome, record state, then replay. The replay must refuse and leave that recorded state unchanged. A separate induced failed-commit test observes invisible staging objects until the stated cleanup condition. No mocks; no current test result claimed.

## Commands and limits

Read the exact CLIENT holdout, API lifecycle, delivery/key capability chains, T-CLIENT-004, and the whole-or-not-at-all sidecar using `nl -ba` and scoped `sed -n`. Ran read-only `git rev-parse HEAD` and scoped `git diff --name-only`. No candidate or runtime writes, network changes, service calls, or probes occurred. Only this follow-up artifact was written.
