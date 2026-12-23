================================================================================
TASK: LOC-002 - Add the rehearsal reader's environment and a deploy command that refuses a wrong target
================================================================================

TASK_TYPE:  CONFIGURATION
PRIORITY:   P0
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-links-open-on-cloud-archive
> Effort: 3 (Blast radius: an environment without its own routes inherits docs.holocrnlib.com, so a wrong config would move production readers to the rehearsal reader when it is deployed.)
> Covers: UC-MIGR-02/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The reader can be built as holocron-web-rehearsal, on its own address and bound only to the rehearsal archive, and its deploy command refuses any other target before uploading.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never let the rehearsal environment claim docs.holocrnlib.com or any route: routes is inherited unless the environment sets its own empty list.
- Never upload or deploy anything in this task; it ends with a dry run and local proof.
- Never bind the rehearsal reader to holocron-archive, holocron-files, holocron-web or holocron-web-auth.
- Never change the top-level production block or what the existing deploy commands do.
- Never put a secret value in the config, the script or its output.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] A dry run prints the agreed rehearsal target and uploads nothing.
- [ ] Each wrong target is refused by name with a non-zero exit and no upload.
- [ ] The production build's settings are the same before and after.
- [ ] The rehearsal build runs locally and answers a malformed token with the withdrawn page and 404.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: packages/web/wrangler.jsonc has only the production reader: docs.holocrnlib.com, the home-device address and the sign-in database. It has no other environment.

Gap: There is no way to build or deploy a reader on another address, and an environment added carelessly would inherit the production domain.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The rehearsal build points only at the rehearsal archive [PRIMARY]
  GIVEN: the rehearsal environment in the reader's Wrangler config
  WHEN:  the operator runs the rehearsal command as a dry run
  THEN:  it builds and prints the target: worker holocron-web-rehearsal, its workers.dev address, no route, SELF bound to itself, ARCHIVE bound to holocron-archive-rehearsal's PublicReader, no home-device address and no D1 or R2, and it uploads nothing

AC-2: A wrong target is refused before upload
  GIVEN: a build that is the production reader, or that claims any route, or whose SELF or ARCHIVE is missing or names another Worker or entrypoint, or that carries a home-device address or a D1 or R2 binding
  WHEN:  the operator runs the rehearsal command
  THEN:  it exits non-zero, names each wrong setting, and uploads nothing

AC-3: Production is untouched
  GIVEN: the reader built with no environment chosen, before and after this change
  WHEN:  the two built configs and the existing deploy commands are compared
  THEN:  name, route, bindings and variables are the same, and the existing deploy and deploy:preview commands still target holocron-web

AC-4: The rehearsal reader starts and shows the withdrawn page
  GIVEN: the rehearsal build running locally with no secrets and no sign-in database
  WHEN:  a visitor opens /d/ with a malformed token
  THEN:  they get 404 with the calm withdrawn page, and the reader makes no request to the home device


--------------------------------------------------------------------------------
ROLLBACK PLAN
--------------------------------------------------------------------------------

- Before any deploy: revert the commit.
- After a later deploy: delete the holocron-web-rehearsal Worker. It holds no data and no reader depends on it.

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/wrangler.jsonc (MODIFY)
- packages/web/package.json (MODIFY)
- packages/web/scripts/deploy-rehearsal-reader.mjs (NEW)
- packages/web/e2e/oc-links-open-on-cloud-archive/rehearsal-reader.test.mjs (NEW)
- packages/web/README.md (MODIFY)

writeProhibited:
- packages/web/scripts/promote-web-version.mjs — It is the production release path.
- packages/web/vite.config.ts — The build already picks the environment from CLOUDFLARE_ENV.
- packages/web/proxy.ts — LOC-003 changes it.
- packages/archive/ — The archive side is LOC-001.
- .github/workflows/ — The rehearsal reader is not a release target.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Check the config the build produced, not the source file.
- Rebuild before every check, because both environments build into the same folder.
- Set workers_dev on and preview addresses off explicitly in the environment.
- Pass the commit hooks and commit the work.

Ask First:
- Changing a name, address, binding or variable in context.x-interface.
- Any command that would contact Cloudflare with write access.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/wrangler.jsonc (MODIFY): The rehearsal environment
- packages/web/scripts/deploy-rehearsal-reader.mjs (NEW): Builds, checks the built target, then uploads, or stops there on a dry run
- packages/web/package.json (MODIFY): The deploy:rehearsal command
- packages/web/e2e/oc-links-open-on-cloud-archive/rehearsal-reader.test.mjs (NEW): Checks the target, the refusals, production's settings and the local start
- packages/web/README.md (MODIFY): How to dry-run and deploy the rehearsal reader, and what must be true first

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/wrangler.jsonc [PRIMARY PATTERN]
   - Focus: The production block and why each binding exists
2. packages/archive/wrangler.jsonc
   - Focus: env.rehearsal: the archive this reader binds to, and how that file writes an environment
3. packages/web/scripts/promote-web-version.mjs
   - Focus: How the production command builds, calls Wrangler and refuses
4. packages/web/lib/env.server.ts
   - Focus: Which variables the reader expects and what it does when they are missing
5. packages/web/proxy.ts
   - Lines: 120-330
   - Focus: How SELF, PUBLIC_DOCS_ORIGIN and CF_VERSION_METADATA are used

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Deploying the rehearsal reader (waits for the owner's Cloudflare permission)
- Reading documents through ARCHIVE (nextjs-planner)
- Cache behavior (LOC-003)
- Sign-in on the rehearsal reader

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- The built rehearsal config claims no route.
- Every wrong target in AC-2 is refused before any upload.
- The production block and commands are unchanged.
- The task ran no upload.

Should check:
- The check reads the built config, not the source.
- No production resource name appears in the rehearsal environment.
- The README says the archive code must be on the rehearsal archive before the reader is deployed.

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
      "packages/web/wrangler.jsonc (MODIFY)",
      "packages/web/package.json (MODIFY)",
      "packages/web/scripts/deploy-rehearsal-reader.mjs (NEW)",
      "packages/web/e2e/oc-links-open-on-cloud-archive/rehearsal-reader.test.mjs (NEW)",
      "packages/web/README.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/web/scripts/promote-web-version.mjs (It is the production release path.)",
      "packages/web/vite.config.ts (The build already picks the environment from CLOUDFLARE_ENV.)",
      "packages/web/proxy.ts (LOC-003 changes it.)",
      "packages/archive/ (The archive side is LOC-001.)",
      ".github/workflows/ (The rehearsal reader is not a release target.)"
    ]
  },
  "requirements": [
    {
      "description": "The built rehearsal reader has the name, address, bindings and variables in context.x-interface, claims no route, and has no home-device address, sign-in database or direct D1 or R2 access.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The rehearsal deploy command checks the config that was actually built and refuses, naming the setting and uploading nothing, whenever it differs from the agreed target.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "The production block, the production build's settings and the existing deploy commands do not change.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The rehearsal build starts without secrets or a sign-in database and answers a malformed token with the calm withdrawn page and status 404.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/wrangler.jsonc",
    "packages/web/package.json",
    "packages/web/README.md"
  ],
  "task_id": "LOC-002",
  "task_type": "CONFIGURATION",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
