# Gate amendments for the planner — sprint 04, two instrument defects

Two gate steps failed for reasons in their own instruments, not in the product. Neither is a
sprint waiver and neither changes a product behaviour. They are recorded here as planning input:
the gate's wording is the planner's to amend and the owner's to authorize (question 4).

## Step 14 — the word-index threshold is 1% above this corpus

The step asks `passages_fts … MATCH 'the'` to be **at least 90% of `passages`**.

Measured on the rehearsal archive at candidate `17fa36f43`:

```
hits       10,628
passages   11,935     →  89.05 %
tombstones 0          ✓
tokens     74         ✓ (equals the inventory's 74)
```

The index is **complete**, proved independently of the threshold:

```sql
SELECT (SELECT count(*) FROM passages_fts) AS fts_rows,
       (SELECT count(*) FROM passages)     AS passages
-- fts_rows 11,935, passages 11,935
```

89.05% of this corpus contains the token `the`; the 90% bar is a load heuristic, and this corpus
sits just under it. The old system is not comparable: `text ILIKE '%the%'` is a substring match
(11,009 of 11,937 = 92.2%), while FTS5 `MATCH 'the'` is a token match.

**Proposed amendment:** replace "`hits` is at least 90 percent of `passages`" with a statement that
actually distinguishes a loaded index from an empty one — for example "`passages_fts` holds a row
for every `passages` row, and `MATCH 'the'` answers at least 80 percent of them". The deterministic
proof is the row-count equality, which the step does not currently ask for.

## Step 15 — the R2 bucket counters never updated, while the bytes are verified

The step asks `wrangler r2 bucket info holocron-files-rehearsal` to read
`object_count: 1155` or more and `bucket_size: 503549928` or more.

Measured three times, 21:27:58, 21:30:28 and 21:33:02 UTC:

```
object_count:           0
bucket_size:            0 B
```

The objects are present and readable, proved three ways in the same run:

- the product's own stage line: `r2-upload: uploaded 796 of 796, re-uploaded 796, already verified
  359, verified 1,155 of 1,155`;
- a direct `npx wrangler r2 object get holocron-files-rehearsal/files/… --remote` returns the
  object's 291,779 bytes;
- `holo migrate parity` reads 1,155 file objects from the bucket's own listing.

The step's own words allow this: "the counters can trail by a few minutes; rerun until they settle;
if the R2 counters have not settled after 15 minutes, stop and report the last two readings". The
counters did not settle in three hours.

**Proposed amendment:** make the step's proof the product's own listing — `holo migrate parity`'s
`file objects 1,155 1,155 same` — and keep the bucket-info read as the corroborating reading it
was meant to be, so a Cloudflare metric outage does not read as a product failure.

## What is *not* here

Step 21's two impossible clauses (same-top ceiling 19 against a bar of 20, and meaning-alone
structurally 0) are **not** instrument defects: they follow from the operator's own
`~/known-answers.json`, and the owner is deciding them now as `q-04-03` (`scope_or_gate_change`).
