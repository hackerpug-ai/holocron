# Isolated archive observation for monitor S10

The monitor and archive code came from e2979a1e7d4aa6ede5260051f908e823ca4e5b64. The original S9 archive was already gone. The replacement used a fresh Cloudflare Worker, D1 database with all four migrations, private R2 bucket and 1,024-dimensional cosine Vectorize index. No production binding, hive, reader, cron or public link was attached. The [configuration](config.json) and [resource receipts](audit.jsonl) identify this instance. Only the supplemental calls ran here. The original incident, retirement, migration and replay observations remain in [S10](../S10.log) and [S9](../S9.log).

The [hosted responses](calls.jsonl) retain the first attempt at every call. Three initial reads returned Cloudflare 1042 before reaching the Worker. After propagation a second temporary client with archive read and research request scopes made the missing reads against the same data. The research result showed the cancellation. Full-text search returned one orchard document and listing returned both private documents. Both clients were revoked and the database was removed.

Of the 16 names, 15 returned successful tool results. The owner excluded creation of public shares. A well-formed request to share a confirmed absent document returned NOT_FOUND with instructions to use a stored ID. The positive share action was exercised only in the prior private local run. The hosted database showed is_public equal to zero for both documents.

Two embedding jobs completed and the index reported two vectors. All three text queries using hybrid retrieval put the orchard document first. The separate attempt to generate a caller-supplied embedding via the account API was unavailable. The direct vector call used a 1,024-dimensional unit vector and returned both passages. That call demonstrates vector retrieval only.

The deletion calls all returned HTTP 200. The cleanup script expected a 404 for an absent index and reported pending on 410. A [separate read](cleanup.json) found all four names absent from inventory, Vectorize reported 410 with index.deleted, and R2 reported 404. No resources remain.

## Usage estimate

Estimated incremental usage was under US$0.01 at published unit rates before account allowances, billing increments and taxes. Actual billing depends on the account. The client made 19 tool requests including three routing errors, plus catalog and revocation checks. No figures were uploaded. The estimate allows for 1,000 BGE input tokens, 20,000 vector dimensions queried or stored, 5,000 D1 writes, a million reads and 100 Worker requests of up to 100 ms CPU each. No subscription changes were made.

The [Workers AI rate](https://developers.cloudflare.com/workers-ai/platform/pricing/) for BGE large was $0.204 per million input tokens. [Vectorize](https://developers.cloudflare.com/vectorize/platform/pricing/) lists $0.01 per million queried dimensions. [D1](https://developers.cloudflare.com/d1/platform/pricing/) lists $1 per million writes and $0.001 per million reads. The [Worker](https://developers.cloudflare.com/workers/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/) estimates use standard usage pricing. The independent receiver and monitor in S9 belonged to the earlier run.
