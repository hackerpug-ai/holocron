---
stability: PRODUCT_CONTEXT
last_validated: 2026-11-02
prd_version: 2.0.0
---

# Holocron Archive / Fulcrum Split

## Product description

Holocron today is one system on one device: a MacBook Pro on the owner's tailnet runs the archive
(documents, search, share links), the web client's origin, the mobile sync, and the research
machinery, all in one Mastra + Postgres process behind a Cloudflare tunnel. This initiative splits
it into two products with one clean boundary:

- **Holocron** becomes the archive, from now on. It moves to Cloudflare — Workers + D1 + R2, with
  Mastra as the agent/workflow logic layer — and serves the public reader, the operator cockpit,
  and the agent door with no machine at the owner's home in any request path.
- **Fulcrum** becomes the local-inference research hive. It moves to the owner's inference machines:
  the hive, its database, and its model router run together on `inference1`, with `inference2` as a
  second model server. It runs research on that local fleet and pushes finished research into
  Holocron through the same client door a terminal agent uses. The laptop and the holocron device
  are not in its path.

## Objective

Holocron becomes an always-available cloud archive that needs no machine at home. Fulcrum becomes a
separate local research system on the owner's own inference machines. It delivers finished research
to Holocron the same way any other authorized client does.

### Goals

- **G1** — Share links, search, and the web cockpit keep working with every home machine switched off.
- **G2** — Fulcrum has no special access. It writes through the same client door as a terminal agent.
- **G3** — Every existing document, file, and share link moves over. No share URL changes.
- **G4** — Search embeddings come from a remote service, not from the Mac minis.

## Problem statement

Verified from the live device on 2026-10-12:

1. **Everything public rests on one laptop.** A wrong hand-run deploy on 2026-10-04 served the
   public "asleep" page for six days across every one of the 67 circulating share links. Deploys
   are a manual release-tree procedure on the same machine that answers every request.
2. **The device was chosen for a workload that went idle.** The backend moved onto the device
   (mk6-migration) so it could reach the local model fleet. Production has since run almost nothing
   but embeddings: of 13,703 model calls ever, 12,212 are embeddings; reasoning roles last ran
   2026-09-05; the last 30 days are 487 calls, every one an embedding. Fulcrum has never run in
   production (`mission_runs`: 0 rows). In-app research and chat are dead (1 research session in
   September, 0 in October; no chat messages since August), while the archive stays alive
   (66 documents in September, 22 in October).
3. **The archive pays the local-fleet tax.** Semantic search on 11,522 passages depends on two Mac
   minis being up; the web-client PRD carries about ten risks and a "device unreachable" state on
   every screen that exist only because the origin is a device.
4. **The device is misbehaving under the weight.** Since 2026-10-11 three janitor jobs each fire
   ~8,400 times/hour; the database is 80 GB, of which ~79 GB is queue bookkeeping and ~300 MB is
   content; a self-hosted Langfuse ClickHouse burns ~8 cores. Nine content workloads (subscriptions,
   feeds, what's-new, digest, shop, toolbelt, assimilation, business-report, audio transcripts) are
   verified dead — no output since August — yet still run.

## Solution summary

Move the archive to Cloudflare (Workers + D1 with FTS5 + R2 + Vectorize, Mastra on Cloudflare as
the logic layer), rehost the agent door (`mcp.holocrnlib.com`) with named, scoped client keys and
a creation writer on every document, and split Fulcrum out as a local hive that claims research
requests left at the archive's door and delivers finished documents through an idempotent,
all-or-nothing delivery contract. Migrate once from device Postgres with vectors re-created
remotely (Workers AI `bge-large-en-v1.5` 1024-d, the ONLY embedding provider; owner ruling
2026-11-09: no OpenAI, no second provider — a parity failure is a product defect to remediate, not
a provider swap), behind a minutes-long
pause-all-writes cutover where reading never pauses, with a checked finish line and a 30-day
rollback window that still supports a lossless return. Retire the dead workloads and deprecate
mobile (sync shutdown and a named key refusal, no app update and no in-app retirement message).
Put a health watch on the public pages and the agent door that alerts inside five minutes. Make
the six-day-outage class structurally impossible (wrangler versioned deploys with one-command
rollback; the monitor is its own Worker no archive deploy can kill).

v1.0.1 corrects the contracts named in
[remediation-ledger.md](./remediation-ledger.md). Runtime acceptance is still pending. Blob
discovery, scheduler identification, deployed size limits, and the real-service gates remain
prerequisites for implementation and cutover.

v2.0.0 names Fulcrum's host. The connection between the products stays one-way: the archive never
calls the local fleet, and a research request reaches it only when Fulcrum collects that request.
Which machine hosts Fulcrum, and which machines serve its models, is configuration, so the owner can
move the host or add a machine later without a code change. The rules are in
[Planning defaults](./11-technical-requirements/00-planning-defaults.md).

---

_Templated from the staged personas, architecture, ui-infra, and synthesis proposals in
`.tmp/kb-prd-plan/archive-fulcrum-split/proposals/`; defect claims verified against the live device
2026-10-12 (see `context-brief.md` in the same folder)._
