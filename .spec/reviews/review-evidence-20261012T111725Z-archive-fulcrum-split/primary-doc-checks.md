# Primary documentation checks

Checked live during this planning review on 2026-10-12. No product runtime verified.

- Cloudflare Workers Context: HTTP waitUntil work has a shared 30-second allowance after response completion or disconnect; unfinished promises are cancelled. The documented alternative for longer reliable background work is Queues. This supports a need for a durable embedding recovery contract, not a runtime failure claim. [Cloudflare Context](https://developers.cloudflare.com/workers/runtime-apis/context/)
- D1 batch: an individual failing statement aborts or rolls back the batch transaction. This establishes SQL-only atomicity; it does not include R2 puts in that transaction. [D1 Database](https://developers.cloudflare.com/d1/worker-api/d1-database/)
- D1 limits: the official platform page states 2,000,000 bytes for a row/string/BLOB, 100,000-byte SQL, 100 bound parameters, and a 30-second query limit. Mastra's D1 integration page states a 1 MiB row limit instead. These official sources disagree; a conservative documented bound plus deployed boundary probes would settle the importer contract. [D1 Limits](https://developers.cloudflare.com/d1/platform/limits/), [Mastra D1](https://mastra.ai/integrations/databases/cloudflare-d1)
- Mastra documents CloudflareDeployer + D1Store initialization and warns that D1 does not store the observability domain. The proposed basic hosting posture is supported in these primary docs. A deploy guide is not proof of this candidate's bundle, routes, or provider wiring. [Mastra Cloudflare](https://mastra.ai/integrations/deploy/cloudflare), [Mastra D1](https://mastra.ai/integrations/databases/cloudflare-d1)
- Cloudflare purge supports prefix requests; accepted success is not proof of cached-byte removal. The plan's prefix strategy is available, and its withdrawal guarantee still needs an observation at the real edge. [Cloudflare Purge](https://developers.cloudflare.com/api/resources/cache/methods/purge/)

These are paraphrases of primary documentation, separated from conclusions about this source candidate.
