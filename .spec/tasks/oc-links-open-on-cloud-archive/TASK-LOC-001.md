================================================================================
TASK: LOC-001 - Let a bound reader open shared documents and figures from the archive Worker
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     5
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 2 (The rule gives 1 (additive, several files, checked locally in workerd); rated 2 because one wrong liveness check here would hand a withdrawn document to a reader.)
> Covers: UC-MIGR-02/AC-2, UC-MIGR-02/AC-3

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

A Worker bound to the archive's PublicReader entrypoint can read a shared document and stream its figures by share token, while the archive's public address still serves only /mcp.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never return a document or figure unless its share token matches and is_public is 1 at the moment of the request.
- Never serve these paths on the archive's public address; only a service binding may reach them.
- Never write to D1 or R2 from this path.
- Never read a whole figure into memory: files up to about 90 MB exist and the Worker has 128 MB.
- Never put a share token in a log line or an answer body.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A bound Worker reads a live document in the agreed JSON shape.
- [ ] A figure's streamed bytes match the stored sha256.
- [ ] Withdrawn, cleared, never-minted and malformed tokens get the same 404 bytes.
- [ ] Missing bytes and storage failures answer 500 and 503 with their named codes.
- [ ] The public address still answers 404 not_found for everything except /mcp, and the existing archive tests pass.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The archive Worker answers only /mcp and gives 404 not_found for every other path. Its D1 holds share tokens, documents and figure rows, and its R2 holds the bytes, but no reader can ask for them.

Gap: The reader must not touch the archive's D1 or R2 itself, so the archive needs an entrypoint that only a bound Worker can call.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: A live link returns its document [PRIMARY]
  GIVEN: an archive holding a document shared with a token, with some optional fields empty
  WHEN:  a Worker bound to PublicReader asks GET /article/<token>
  THEN:  it gets 200 and the JSON described in context.x-interface, with the stored title, content and category, the dates in the stated formats, and empty optional fields left out

AC-2: A live document's figure arrives as stored, streamed
  GIVEN: a live document with an attached figure whose bytes are in the file store, including one of tens of megabytes
  WHEN:  the bound Worker asks GET /article/<token>/assets/<fileObjectId>
  THEN:  it gets 200, bytes whose sha256 equals the stored file's, the stored content type, the object's length and Cache-Control: no-store, and the archive passes the body through without reading it whole into memory

AC-3: A link that is not live gives one answer
  GIVEN: a private document that kept its token, a document whose token was cleared, a token never minted, a malformed token, and a figure attached to a different document
  WHEN:  the bound Worker asks for each document, and for a figure under each
  THEN:  every document request gets 404 with the same bytes, every figure request gets 404 with the same bytes, and nothing in either says which case it was or names the document

AC-4: Lost data is a failure, never a withdrawn link
  GIVEN: a live document whose figure row has no stored bytes, or a database or file store that fails
  WHEN:  the bound Worker asks for the figure or the document
  THEN:  it gets figure_bytes_missing with 500 or archive_unavailable with 503, and never a 404 or an empty 200

AC-5: The public address gains nothing and reading changes nothing
  GIVEN: the archive Worker running in read-only mode
  WHEN:  a stranger asks its public address for /article/<token> and the figure path, and the bound Worker reads documents and figures
  THEN:  the stranger gets the same 404 not_found as for any other path, /mcp answers as before, and the reads write no row or object and start no embedding work


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/src/door/public-reader.ts (NEW)
- packages/archive/src/index.ts (MODIFY)
- packages/archive/tests/workerd/public-reader.test.ts (NEW)
- packages/archive/vitest.workers.config.ts (MODIFY)
- packages/archive/README.md (MODIFY)

writeProhibited:
- packages/archive/wrangler.jsonc — The entrypoint needs no binding, route or environment change on the archive side.
- packages/archive/migrations/ — The tables and the index on share_token already exist.
- packages/platform/ — The home device's reader is the contract to match, not to change.
- packages/web/ — The reader side is LOC-002, LOC-003 and nextjs-planner's tasks.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Follow docs/code-quality/profile.md: request handling lives under packages/archive/src/door/.
- Keep Env and binding types local and structural, as src/index.ts explains, so the root typecheck covers the package.
- Run against real local D1 and R2 in workerd; mock neither.
- Pass the commit hooks and commit the work.

Ask First:
- Changing any name, path, status or field in context.x-interface: two other planners build on it.
- Adding a migration or an index.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/src/door/public-reader.ts (NEW): Resolves a share token, returns its document and streams its figures
- packages/archive/src/index.ts (MODIFY): Exports the PublicReader entrypoint; the default handler stays as it is
- packages/archive/tests/workerd/public-reader.test.ts (NEW): Checks the interface against real local D1 and R2
- packages/archive/vitest.workers.config.ts (MODIFY): Only if the tests need a binding to the entrypoint
- packages/archive/README.md (MODIFY): Says what PublicReader serves and that only a binding reaches it

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/http/article.ts [PRIMARY PATTERN]
   - Lines: 1-75
   - Focus: The JSON shape and the live-link and figure queries to match
2. packages/platform/src/http/hono-app.ts
   - Lines: 215-300
   - Focus: The device's statuses, bodies and headers for the document and the figure
3. packages/archive/src/index.ts
   - Focus: The entry to extend and why its types are local
4. packages/archive/migrations/0001_door_v1.sql
   - Focus: documents, document_assets, file_objects and the unique index on share_token
5. packages/archive/tests/sprint-01/cfw007-write-lock.e2e.test.ts
   - Focus: How a test in the workerd lane uses the real local D1 and R2

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Any reader route or page (nextjs-planner)
- The list of public links and the link check (mastra-planner)
- Deploying the archive Worker anywhere
- Range requests, resizing or caching of figures

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No path returns a document or figure when is_public is 0 or the token does not match.
- The archive's public address serves nothing new.
- Figure bodies are streamed.
- Withdrawn and never-minted answers are byte-identical.
- Missing bytes and storage failures are never a 404.

Should check:
- The JSON matches the device's shape, including which fields are left out.
- Lookups use the existing indexes.
- No token reaches a log.
- The interface in context.x-interface is implemented by name.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/archive/src/door/public-reader.ts (NEW)",
      "packages/archive/src/index.ts (MODIFY)",
      "packages/archive/tests/workerd/public-reader.test.ts (NEW)",
      "packages/archive/vitest.workers.config.ts (MODIFY)",
      "packages/archive/README.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/wrangler.jsonc (The entrypoint needs no binding, route or environment change on the archive side.)",
      "packages/archive/migrations/ (The tables and the index on share_token already exist.)",
      "packages/platform/ (The home device's reader is the contract to match, not to change.)",
      "packages/web/ (The reader side is LOC-002, LOC-003 and nextjs-planner's tasks.)"
    ]
  },
  "requirements": [
    {
      "description": "GET /article/<token> on PublicReader returns a live document in the same JSON shape the home device returns: same field names and types, empty string for a missing title, content or category, optional fields left out when empty.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "GET /article/<token>/assets/<fileObjectId> streams the stored bytes unchanged with their content type and length, and never buffers a whole figure.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Withdrawn, cleared, never-minted and malformed tokens get byte-identical 404 answers, and a figure is served only through a live document it is attached to.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "Missing figure bytes answer 500 figure_bytes_missing and a storage failure answers 503 archive_unavailable, so a data loss cannot pass for a withdrawn link.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "Only /mcp is served on the archive's public address; PublicReader works in read-only mode, writes nothing and starts no background work.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/src/index.ts",
    "packages/archive/vitest.workers.config.ts",
    "packages/archive/README.md"
  ],
  "task_id": "LOC-001",
  "task_type": "FEATURE",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "01b0008b613fdfeee0653217694e9e1e0f11efc7",
  "task": "LOC-001",
  "test_summary": {
    "changed_files": [
      "packages/archive/README.md",
      "packages/archive/src/door/public-reader.ts",
      "packages/archive/src/index.ts",
      "packages/archive/tests/workerd/public-reader.test.ts",
      "packages/archive/vitest.workers.config.ts"
    ],
    "risks": [
      "The first lint run found one formatting error in the driver’s ignored .kb-inbox report from cycle 1. I preserved it and reran lint on a clean export of all 15,559 tracked files verified against this SHA.",
      "The first admission run lost a socket (UND_ERR_SOCKET, 7 passed and 1 failed). All eight cases passed on rerun with fresh HTTP connections. The temporary fresh.cjs sets Undici’s global dispatcher to new Agent({ pipelining: 0 }) in Vitest clients. The Worker, tests and port 8791 were unchanged.",
      "Checks ran locally using the project commands because the mounted check tool was unavailable. No deployment or remote Cloudflare operation was performed. The sprint driver owns independent review."
    ],
    "summary": "PublicReader checks D1 visibility on every request and streams attached R2 figures through a service binding. It returns identical 404 bodies for unavailable links, 500 for missing figure bytes and 503 for storage failures. The public handler still serves only /mcp. All seven reader cases failed before implementation. On the merged candidate all seven passed, as did all 23 local door cases including the two catalog regressions repaired by LOC-004. No new source changes or commit were needed. The worktree is clean and all local servers started for this run have stopped.",
    "tests": [
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts tests/sprint-01/door-search.test.ts",
        "output": "3 passed across both repaired files.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/workerd/public-reader.test.ts --reporter=verbose",
        "output": "7 passed, including the 24 MiB SHA-256 and length check, withdrawal, storage failures and public isolation.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts",
        "output": "10 passed across 4 files, including the 7 reader tests.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts tests/sprint-01/door-admission.test.ts tests/harness/harness-boot.test.ts --reporter=verbose --execArgv=--require=/tmp/loc001-recheck.8sCrV92X/fresh.cjs",
        "output": "8 passed across 3 files.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-014-duplicate-figure.test.ts tests/sprint-01/door-auth-refusal.test.ts tests/sprint-01/door-deliver-retry.test.ts tests/sprint-01/door-deliver.test.ts tests/sprint-01/door-documents.test.ts tests/sprint-01/door-list-writer.test.ts tests/sprint-01/door-list.test.ts tests/sprint-01/door-share.test.ts tests/sprint-01/clients-import-legacy.test.ts --reporter=verbose --execArgv=--require=/tmp/loc001-recheck.8sCrV92X/fresh.cjs",
        "output": "12 passed across 9 files, including staging recovery after a real restart.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts tests/sprint-01/door021-preview.e2e.test.ts -t 'DOOR-002-DEFAULT-DENY|DOOR-002-BINDINGS|DOOR-021-CONFIG'",
        "output": "3 selected local cases passed. The filter skipped 4 other cases.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts",
        "output": "1 passed against local D1.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-04/search-recall-fusion.test.ts",
        "output": "27 passed.",
        "result": "pass"
      },
      {
        "command": "pnpm run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint",
        "output": "Exit 0 on a clean export of this commit. Biome checked 1,834 files with 739 warnings, 219 informational diagnostics and no errors.",
        "result": "pass"
      },
      {
        "command": "pnpm run fallow:boundaries",
        "output": "No issues found. Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm run test:unit --maxWorkers=1",
        "output": "811 passed, 31 skipped. Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec wrangler deploy --dry-run --outdir /tmp/loc001-recheck.8sCrV92X/bundle",
        "output": "Dry run only. Wrangler measured 1324.73 KiB, 232.22 KiB gzipped.",
        "result": "pass"
      },
      {
        "command": "pnpm run test:cli --reporter=verbose --execArgv=--require=/tmp/loc001-recheck.8sCrV92X/fresh.cjs",
        "output": "10 passed across 7 files.",
        "result": "pass"
      }
    ]
  }
}
```
