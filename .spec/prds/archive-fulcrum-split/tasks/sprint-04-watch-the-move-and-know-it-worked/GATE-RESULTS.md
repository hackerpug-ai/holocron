# Gate Results: sprint-04-watch-the-move-and-know-it-worked

## ✗ UNVERIFIED — the gate did not complete

**Verdict:** blocked. Three attempts were made; each failed on a real product defect, and the
third could not finish because the machine's Cloudflare login dies partway through a long walk.

**What this means for you:** the inventory leg works and its numbers are true — you can see what
will move, what stays behind and what is unknown, and it changes nothing. The copy leg does not
finish yet: the snapshot aborts, so the rehearsal, parity and known-answer steps never run.

## What was found and fixed during the gate

| Attempt | Failed at | Cause | Fixed |
|---|---|---|---|
| 1 | step 5 | the writers check counted the platform's own `version` and `queue_backend_meta` heartbeat, so it refused forever while the platform served | yes — those two tables are excluded by name; verified live: `no one is writing the old system's database (watched 30 seconds)`, exit 0 |
| 2 | step 6 | `pg_restore` aborted with `schema "zero_0" does not exist`: the sync engine's DDL event trigger lives in `zero_0`, and `pg_dump -N zero_0` dropped the schema but kept the trigger | yes — the schema pass now selects `public`; verified against production read-only: restore exit 0, 1,894 documents, 11,930 passages, 1,155 file objects |
| 3 | step 6 | the Cloudflare credential was refused mid-copy | no — see below |

## What still blocks the gate

The product refreshes the stored Cloudflare OAuth token **in memory only**
(`packages/platform/src/migrate/load/cf-api.ts`). Each refresh rotates the refresh token and never
writes it back, so the machine's login is dead after the first refresh and every later command is
refused. A gate walk takes about two hours; the login does not survive it. This is recorded in
`docs/code-quality/known-problems.md` and was raised as an upstream finding by the adversarial
review.

## Steps that passed

1, 2, 3, 4, 5, 8, 9 and 32 (first contact). Step 32's every claim about this machine was
independently confirmed by read-only `psql` and volume reads.

## Steps not reached

6 (partially), 7 (partially), 10–30 (all depend on the snapshot), 31 (withdrawn by the owner).
