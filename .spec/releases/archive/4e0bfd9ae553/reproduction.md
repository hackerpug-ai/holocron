# S9 · D1 cannot verify a full page of documents

The candidate successfully loads 101 synthetic documents. Its first full read of document values fails in both local Workerd and an independent hosted D1. A resumed load uses the same comparison before it writes. Operators cannot rely on a successful row count to resume a real migration.

## Reproduction on an empty isolated target

1. At the recorded revision apply the four candidate migrations to a new disposable D1. Use synthetic data only.
2. Write a valid bundle with 101 distinct document IDs, plain text, no writers, all private, and the other four tables empty. Run the candidate’s importBundle, then verifyImported with its normal D1 API.
3. The document count returns 101. The next read requests 21 import columns from documents with 100 bound ID equalities joined by 99 ORs. See the complete generated query and [hosted receipt](hosted/values.jsonl).
4. Expected behavior is a successful comparison with 101 matching rows and no differences. The actual response is HTTP 400 with “Expression tree is too large (maximum depth 100): SQLITE_ERROR”. The [Workerd receipt](workerd-comparison.log) shows the same error.
5. The first diagnostic adapter capped each generated request at 99 on the same hosted target. That split the 100-key page into 99 and 1 and left the final single-key request intact. All 101 rows matched and integrity passed.
6. A [separate diagnostic after the judge inputs were frozen](hosted/split.jsonl) used a fresh disposable database and exactly two requests for document values. They returned 99 and 2 rows. The adapter regrouped the rows by ID for the original comparator. All 101 distinct rows matched and the integrity check passed. This supplements the failure report only. No product changes were made. The private copy used direct SQLite reads for parity, so it cannot establish success of the D1 API path.

The query is built in `packages/platform/src/migrate/load/d1-import.ts` lines 608–628. The current page limit accounts for the number of bound parameters without accounting for expression depth. Repair verification should exercise both single-column and composite keys and include a changed-value negative control.
