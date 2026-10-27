export default {
  verification: [
    {
      id: 'typecheck',
      command: 'corepack pnpm@9.15.4 run typecheck',
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'lint',
      command: 'corepack pnpm@9.15.4 run lint',
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'boundaries',
      command: 'corepack pnpm@9.15.4 run fallow:boundaries',
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'web-typecheck',
      command: 'corepack pnpm@9.15.4 --filter @holocron/web run typecheck',
      taskIds: [
        's14v3-bff-001',
        's14v3-design-001',
        's14v3-e2e-001',
        's14v3-plat-002',
        's14v3-bff-002',
        's14v3-lib-001',
        's14v3-e2e-002',
        's14v3-e2e-003',
        's14v3-edge-001',
        's14v3-e2e-004',
        's14v3-edge-002',
      ],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'web-lint',
      command: 'corepack pnpm@9.15.4 --filter @holocron/web run lint',
      taskIds: [
        's14v3-bff-001',
        's14v3-design-001',
        's14v3-e2e-001',
        's14v3-plat-002',
        's14v3-bff-002',
        's14v3-lib-001',
        's14v3-e2e-002',
        's14v3-e2e-003',
        's14v3-edge-001',
        's14v3-e2e-004',
        's14v3-edge-002',
      ],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'web-boundaries',
      command: 'corepack pnpm@9.15.4 --filter @holocron/web run fallow:boundaries',
      taskIds: [
        's14v3-bff-001',
        's14v3-design-001',
        's14v3-e2e-001',
        's14v3-plat-002',
        's14v3-bff-002',
        's14v3-lib-001',
        's14v3-e2e-002',
        's14v3-e2e-003',
        's14v3-edge-001',
        's14v3-e2e-004',
        's14v3-edge-002',
      ],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'unit',
      command:
        'corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=node_modules/.cache/ship-commander/unit.json',
      executable: 'corepack',
      argv: [
        'pnpm@9.15.4',
        'exec',
        'vitest',
        'run',
        '--project',
        'unit',
        '--reporter=json',
        '--outputFile=node_modules/.cache/ship-commander/unit.json',
      ],
      timeoutMs: 600000,
      reportPath: 'node_modules/.cache/ship-commander/unit.json',
      countField: 'numPassedTests',
      stage: 'test',
    },
    {
      id: 's14v3-bff-001-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-001 -- bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs',
      taskIds: ['s14v3-bff-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-design-001-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-design-001 -- node packages/web/scripts/verify-revocation-components.mjs',
      taskIds: ['s14v3-design-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-e2e-001-proof',
      command:
        "node scripts/sc-sprint14-check.mjs s14v3-e2e-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/revocation-world.self-check.spec.ts --project=chromium --grep 'E2E14-001 revocation lane self-check'",
      taskIds: ['s14v3-e2e-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-plat-001-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-plat-001 -- corepack pnpm@9.15.4 exec vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts',
      taskIds: ['s14v3-plat-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-plat-002-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-plat-002 -- bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs',
      taskIds: ['s14v3-plat-002'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-bff-002-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-002 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/bff14-002-refused-unshare.spec.ts --project=chromium --grep BFF14-002',
      taskIds: ['s14v3-bff-002'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-lib-001-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium',
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-e2e-002-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-e2e-002 -- python3 /Users/justinrich/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-14-revocation-is-one-click-and-a-stated-bound --flow UC-SHARE-03/one-action-revokes-the-bound-is-stated-and-the-link-is-dead-inside-it --expect green',
      taskIds: ['s14v3-e2e-002'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-e2e-003-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-e2e-003 -- python3 /Users/justinrich/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-14-revocation-is-one-click-and-a-stated-bound --flow UC-SHARE-03/the-recipient-s-saved-link-stays-withdrawn-and-a-re-share-issues-a-new --expect green',
      taskIds: ['s14v3-e2e-003'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-edge-001-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-edge-001 -- bun test packages/web/e2e/sprint-14/edge14-verify-live.test.mjs',
      taskIds: ['s14v3-edge-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-e2e-004-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-e2e-004 -- python3 /Users/justinrich/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-14-revocation-is-one-click-and-a-stated-bound --flow journeys/j-audit-and-revoke --expect green',
      taskIds: ['s14v3-e2e-004'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 's14v3-edge-002-proof',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-edge-002 -- bun test packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs',
      taskIds: ['s14v3-edge-002'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'library-design-application',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium',
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'bff-002-pip-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-002 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing',
      taskIds: ['s14v3-bff-002'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'lib-001-pip-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing',
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'bff-002-invalidation-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-002 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium',
      taskIds: ['s14v3-bff-002'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'bff-001-sprint12-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-001 -- bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs',
      taskIds: ['s14v3-bff-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'bff-001-opengraph-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium',
      taskIds: ['s14v3-bff-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'bff-001-asset-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test packages/web/e2e/public-asset-route.spec.ts --project=chromium',
      taskIds: ['s14v3-bff-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'bff-001-withdrawn-cache-regression',
      command:
        'node scripts/sc-sprint14-check.mjs s14v3-bff-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium',
      taskIds: ['s14v3-bff-001'],
      timeoutMs: 1800000,
      terminationGraceMs: 1800000,
      stage: 'test',
    },
    {
      id: 'revocation-world.self-check-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/revocation-world.self-check.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-e2e-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'revocation-world.self-check-coldboot',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/revocation-world.self-check.spec.ts --policy .spec/e2e-policy/coldboot.json --governed',
      taskIds: ['s14v3-e2e-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'bff14-002-refused-unshare-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/bff14-002-refused-unshare.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-bff-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'lib14-001-row-states-bound-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'lib14-001-row-states-bound-coldboot',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/coldboot.json --governed',
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'design14-001-revocation-statement-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'one-action-revokes-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/one-action-revokes.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-e2e-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'one-action-revokes-coldboot',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/one-action-revokes.spec.ts --policy .spec/e2e-policy/coldboot.json --governed',
      taskIds: ['s14v3-e2e-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'saved-link-stays-withdrawn-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/saved-link-stays-withdrawn.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-e2e-003'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'saved-link-stays-withdrawn-coldboot',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/saved-link-stays-withdrawn.spec.ts --policy .spec/e2e-policy/coldboot.json --governed',
      taskIds: ['s14v3-e2e-003'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'j-audit-and-revoke-surface',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/j-audit-and-revoke.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed',
      taskIds: ['s14v3-e2e-004'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'j-audit-and-revoke-coldboot',
      command:
        'python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/j-audit-and-revoke.spec.ts --policy .spec/e2e-policy/coldboot.json --governed',
      taskIds: ['s14v3-e2e-004'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'design-module-purity',
      command:
        "node -e 'const fs=require('\"'\"'node:fs'\"'\"'); const re=new RegExp(process.argv[1]); for(const path of process.argv.slice(2)){if(re.test(fs.readFileSync(path,'\"'\"'utf8'\"'\"')))throw new Error('\"'\"'Forbidden contract pattern in '\"'\"'+path)}' '@trpc|@tanstack|useShareMutation|useState|useEffect|server/|\\b60\\b' packages/web/components/molecules/RevocationStatement.tsx",
      taskIds: ['s14v3-design-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'library-no-bound-literal',
      command:
        "node -e 'const fs=require('\"'\"'node:fs'\"'\"'); const re=new RegExp(process.argv[1]); for(const path of process.argv.slice(2)){if(re.test(fs.readFileSync(path,'\"'\"'utf8'\"'\"')))throw new Error('\"'\"'Forbidden contract pattern in '\"'\"'+path)}' '\\b60\\b' packages/web/components/library/LibraryData.tsx packages/web/components/screens/LibraryScreen.tsx",
      taskIds: ['s14v3-lib-001'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'bff-hook-forbidden',
      command:
        "node -e 'const fs=require('\"'\"'node:fs'\"'\"'); const re=new RegExp(process.argv[1]); for(const path of process.argv.slice(2)){if(re.test(fs.readFileSync(path,'\"'\"'utf8'\"'\"')))throw new Error('\"'\"'Forbidden contract pattern in '\"'\"'+path)}' 'documents\\.search|onMutate|onSettled|setQueryData|toast\\.add|error\\.message|revalidatePath|router\\.refresh' packages/web/components/library/useShareMutation.ts",
      taskIds: ['s14v3-bff-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'bff-hook-announcements',
      command:
        "node -e 'const fs=require('\"'\"'node:fs'\"'\"');const s=fs.readFileSync('\"'\"'packages/web/components/library/useShareMutation.ts'\"'\"','\"'\"'utf8'\"'\"');for(const n of ['\"'\"'announceUnshared(data.documentId, data.revocationSlaSeconds)'\"'\"','\"'\"'announceUnshareRefused(variables.id)'\"'\"'])if(s.split(n).length!==2)throw new Error('\"'\"'Expected exactly one '\"'\"'+n)'",
      taskIds: ['s14v3-bff-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'sprint14-default-collection',
      command:
        "node -e 'const {spawnSync}=require('\"'\"'node:child_process'\"'\"'); const env={...process.env};for(const k of ['\"'\"'E2E_REVOCATION_GATED'\"'\"','\"'\"'E2E_SHARE_AUDIT_GATED'\"'\"'])delete env[k];const r=spawnSync('\"'\"'corepack'\"'\"',['\"'\"'pnpm@9.15.4'\"'\"','\"'\"'--filter'\"'\"','\"'\"'@holocron/web'\"'\"','\"'\"'exec'\"'\"','\"'\"'playwright'\"'\"','\"'\"'test'\"'\"','\"'\"'--list'\"'\"','\"'\"'--project=chromium'\"'\"'],{env,encoding:'\"'\"'utf8'\"'\"'});if(r.error)throw r.error;if(r.status!==0){process.stderr.write(r.stderr);process.exit(r.status??1)}if(r.stdout.includes('\"'\"'sprint-14/'\"'\"'))throw new Error('\"'\"'Sprint14 entered default collection'\"'\"');console.log('\"'\"'default collection excludes sprint-14'\"'\"')'",
      taskIds: ['s14v3-e2e-001'],
      timeoutMs: 600000,
      stage: 'test',
    },
    {
      id: 'platform-ci-closed-gate',
      command:
        "node -e 'const {spawnSync}=require('\"'\"'node:child_process'\"'\"');const r=spawnSync('\"'\"'corepack'\"'\"',['\"'\"'pnpm@9.15.4'\"'\"','\"'\"'exec'\"'\"','\"'\"'vitest'\"'\"','\"'\"'run'\"'\"','\"'\"'--project'\"'\"','\"'\"'integration'\"'\"','\"'\"'packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts'\"'\"'],{env:{...process.env,CI:'\"'\"'true'\"'\"',PLATFORM_IT:'\"'\"'1'\"'\"',DATABASE_URL:undefined},encoding:'\"'\"'utf8'\"'\"'});if(r.error)throw r.error;process.stdout.write(r.stdout);process.stderr.write(r.stderr);if(r.status!==0)process.exit(r.status??1);if(!/Tests\\s+1 passed/.test(r.stdout))throw new Error('\"'\"'Expected one closed-gate test'\"'\"')'",
      taskIds: ['s14v3-plat-001'],
      timeoutMs: 600000,
      stage: 'test',
    },
    {
      id: 'plat-002-closed-gate',
      command:
        "node -e 'const {spawnSync}=require('\"'\"'node:child_process'\"'\"');const env={...process.env};delete env[process.argv[1]];const r=spawnSync('\"'\"'bun'\"'\"',['\"'\"'test'\"'\"',process.argv[2]],{env,encoding:'\"'\"'utf8'\"'\"'});if(r.error)throw r.error;const out=r.stdout+r.stderr;if(r.status!==1)throw new Error('\"'\"'Ungated lane must exit 1, got '\"'\"'+r.status);const count=Number(process.argv[3]);const needle='\"'\"'set '\"'\"'+process.argv[1]+'\"'\"'=1 to run this lane against production'\"'\"';if(out.split(needle).length-1<count)throw new Error('\"'\"'Missing named closed-gate refusals'\"'\"');if(!new RegExp('\"'\"'\\\\b'\"'\"'+count+'\"'\"' fail\\\\b'\"'\"').test(out)||!new RegExp('\"'\"'\\\\b0 pass\\\\b'\"'\"').test(out))throw new Error('\"'\"'Wrong ungated test counts'\"'\"');console.log('\"'\"'Ungated lane rejected with '\"'\"'+count+'\"'\"' failures and zero passes'\"'\"')' HOLO_REVOCATION_LIVE packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs 6",
      taskIds: ['s14v3-plat-002'],
      timeoutMs: 600000,
      stage: 'test',
    },
    {
      id: 'edge-001-closed-gate',
      command:
        "node -e 'const {spawnSync}=require('\"'\"'node:child_process'\"'\"');const env={...process.env};delete env[process.argv[1]];const r=spawnSync('\"'\"'bun'\"'\"',['\"'\"'test'\"'\"',process.argv[2]],{env,encoding:'\"'\"'utf8'\"'\"'});if(r.error)throw r.error;const out=r.stdout+r.stderr;if(r.status!==1)throw new Error('\"'\"'Ungated lane must exit 1, got '\"'\"'+r.status);const count=Number(process.argv[3]);const needle='\"'\"'set '\"'\"'+process.argv[1]+'\"'\"'=1 to run this lane against production'\"'\"';if(out.split(needle).length-1<count)throw new Error('\"'\"'Missing named closed-gate refusals'\"'\"');if(!new RegExp('\"'\"'\\\\b'\"'\"'+count+'\"'\"' fail\\\\b'\"'\"').test(out)||!new RegExp('\"'\"'\\\\b0 pass\\\\b'\"'\"').test(out))throw new Error('\"'\"'Wrong ungated test counts'\"'\"');console.log('\"'\"'Ungated lane rejected with '\"'\"'+count+'\"'\"' failures and zero passes'\"'\"')' HOLO_DEPLOY_LIVE packages/web/e2e/sprint-14/edge14-verify-live.test.mjs 5",
      taskIds: ['s14v3-edge-001'],
      timeoutMs: 600000,
      stage: 'test',
    },
    {
      id: 'edge-002-closed-gate',
      command:
        "node -e 'const {spawnSync}=require('\"'\"'node:child_process'\"'\"');const env={...process.env};delete env[process.argv[1]];const r=spawnSync('\"'\"'bun'\"'\"',['\"'\"'test'\"'\"',process.argv[2]],{env,encoding:'\"'\"'utf8'\"'\"'});if(r.error)throw r.error;const out=r.stdout+r.stderr;if(r.status!==1)throw new Error('\"'\"'Ungated lane must exit 1, got '\"'\"'+r.status);const count=Number(process.argv[3]);const needle='\"'\"'set '\"'\"'+process.argv[1]+'\"'\"'=1 to run this lane against production'\"'\"';if(out.split(needle).length-1<count)throw new Error('\"'\"'Missing named closed-gate refusals'\"'\"');if(!new RegExp('\"'\"'\\\\b'\"'\"'+count+'\"'\"' fail\\\\b'\"'\"').test(out)||!new RegExp('\"'\"'\\\\b0 pass\\\\b'\"'\"').test(out))throw new Error('\"'\"'Wrong ungated test counts'\"'\"');console.log('\"'\"'Ungated lane rejected with '\"'\"'+count+'\"'\"' failures and zero passes'\"'\"')' HOLO_REVOCATION_LIVE packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs 1",
      taskIds: ['s14v3-edge-002'],
      timeoutMs: 600000,
      stage: 'test',
    },
    {
      id: 'canary-record-tracked',
      command: 'git ls-files --error-unmatch .tmp/PLAT14-002/canary.json',
      taskIds: ['s14v3-plat-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 'canary-evidence-hygiene',
      command:
        "node -e 'const fs=require('\"'\"'node:fs'\"'\"'),path=require('\"'\"'node:path'\"'\"');function scan(p){for(const e of fs.readdirSync(p,{withFileTypes:true})){const q=path.join(p,e.name);if(e.isDirectory())scan(q);else if(e.isFile()&&/Bearer [A-Za-z0-9]/.test(fs.readFileSync(q,'\"'\"'utf8'\"'\"')))throw new Error('\"'\"'Credential-shaped evidence refused: '\"'\"'+q)}}scan('\"'\"'.tmp/PLAT14-002'\"'\"')'",
      taskIds: ['s14v3-plat-002'],
      timeoutMs: 600000,
      stage: 'verify',
    },
    {
      id: 's1-bff-001-01',
      command: 'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/drift"',
      taskIds: ['s1-BFF-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-bff-001-02',
      command:
        'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"',
      taskIds: ['s1-BFF-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-bff-001-03',
      command: 'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"',
      taskIds: ['s1-BFF-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-002-04',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS',
      taskIds: ['s1-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-002-05',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY',
      taskIds: ['s1-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-002-06',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN',
      taskIds: ['s1-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-002-07',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES',
      taskIds: ['s1-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-009-08',
      command:
        'pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path',
      taskIds: ['s1-DOOR-009'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-bff-101-09',
      command:
        'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"',
      taskIds: ['s1-BFF-101'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-001-10',
      command:
        'bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK',
      taskIds: ['s1-DOOR-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-001-11',
      command:
        'bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-FAILS-CLOSED',
      taskIds: ['s1-DOOR-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-001-12',
      command:
        'bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES',
      taskIds: ['s1-DOOR-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-016-13',
      command:
        'DOOR_TARGET_URL=https://example.invalid/mcp pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-TARGET-SWITCH',
      taskIds: ['s1-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-016-14',
      command:
        'pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT',
      taskIds: ['s1-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-016-15',
      command:
        'pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-GIVEN-DIR',
      taskIds: ['s1-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-016-16',
      command:
        'pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-SECOND-BOOT',
      taskIds: ['s1-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-021-17',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG',
      taskIds: ['s1-DOOR-021'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-021-18',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED',
      taskIds: ['s1-DOOR-021'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-021-19',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE',
      taskIds: ['s1-DOOR-021'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-022-20',
      command:
        'npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT',
      taskIds: ['s1-DOOR-022'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-003-21',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION',
      taskIds: ['s1-DOOR-003'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-004-22',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE',
      taskIds: ['s1-DOOR-004'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-024-23',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE',
      taskIds: ['s1-DOOR-024'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-cli-102-24',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS',
      taskIds: ['s1-CLI-102'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-cli-102-25',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP',
      taskIds: ['s1-CLI-102'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-013-26',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS',
      taskIds: ['s1-DOOR-013'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-023-27',
      command:
        'pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME',
      taskIds: ['s1-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-023-28',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT',
      taskIds: ['s1-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-023-29',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE',
      taskIds: ['s1-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-023-30',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY',
      taskIds: ['s1-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-007-31',
      command:
        'HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management',
      taskIds: ['s1-DOOR-007'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-007-32',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once',
      taskIds: ['s1-DOOR-007'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-cli-101-33',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients',
      taskIds: ['s1-CLI-101'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-005-34',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL',
      taskIds: ['s1-DOOR-005'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-005-35',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED',
      taskIds: ['s1-DOOR-005'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-005-36',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY',
      taskIds: ['s1-DOOR-005'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-008-37',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke',
      taskIds: ['s1-DOOR-008'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-008-38',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone',
      taskIds: ['s1-DOOR-008'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-008-39',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound',
      taskIds: ['s1-DOOR-008'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-010-40',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE',
      taskIds: ['s1-DOOR-010'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-010-41',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER',
      taskIds: ['s1-DOOR-010'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-010-42',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE',
      taskIds: ['s1-DOOR-010'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-006-43',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING',
      taskIds: ['s1-DOOR-006'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-006-44',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE',
      taskIds: ['s1-DOOR-006'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-017-45',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS',
      taskIds: ['s1-DOOR-017'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-020-46',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR',
      taskIds: ['s1-DOOR-020'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-cfw-007-47',
      command:
        'pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK',
      taskIds: ['s1-CFW-007'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-011-48',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT',
      taskIds: ['s1-DOOR-011'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-019-49',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES',
      taskIds: ['s1-DOOR-019'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-012-50',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE',
      taskIds: ['s1-DOOR-012'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-014-51',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE',
      taskIds: ['s1-DOOR-014'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-015-52',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT',
      taskIds: ['s1-DOOR-015'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1-door-018-53',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW',
      taskIds: ['s1-DOOR-018'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-bff-001-01',
      command: 'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"',
      taskIds: ['s1v3-BFF-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-bff-001-02',
      command: 'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/drift"',
      taskIds: ['s1v3-BFF-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-bff-001-03',
      command:
        'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"',
      taskIds: ['s1v3-BFF-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-002-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES',
      taskIds: ['s1v3-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-002-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY',
      taskIds: ['s1v3-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-002-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN',
      taskIds: ['s1v3-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-002-04',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS',
      taskIds: ['s1v3-DOOR-002'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-009-01',
      command:
        'pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path',
      taskIds: ['s1v3-DOOR-009'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-bff-101-01',
      command:
        'bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-101/search-pin"',
      taskIds: ['s1v3-BFF-101'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-001-01',
      command:
        'bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-CAPTURE-CHECK',
      taskIds: ['s1v3-DOOR-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-001-02',
      command:
        'bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-SAMPLES',
      taskIds: ['s1v3-DOOR-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-001-03',
      command:
        'bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs -t DOOR-001-FAILS-CLOSED',
      taskIds: ['s1v3-DOOR-001'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-016-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-BOOT',
      taskIds: ['s1v3-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-016-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-GIVEN-DIR',
      taskIds: ['s1v3-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-016-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-SECOND-BOOT',
      taskIds: ['s1v3-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-016-04',
      command:
        'DOOR_TARGET_URL=https://example.invalid/mcp pnpm -C packages/archive exec vitest run tests/harness/harness-boot.test.ts -t HARNESS-TARGET-SWITCH',
      taskIds: ['s1v3-DOOR-016'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-021-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE',
      taskIds: ['s1v3-DOOR-021'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-021-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED',
      taskIds: ['s1v3-DOOR-021'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-021-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG',
      taskIds: ['s1v3-DOOR-021'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-022-01',
      command:
        'npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT',
      taskIds: ['s1v3-DOOR-022'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-003-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door003-migration.test.ts -t DOOR-003-MIGRATION',
      taskIds: ['s1v3-DOOR-003'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-004-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-endpoint.test.ts -t DOOR-004-HANDSHAKE',
      taskIds: ['s1v3-DOOR-004'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-024-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door024-mastra-bundle.e2e.test.ts -t DOOR-024-MASTRA-BUNDLE',
      taskIds: ['s1v3-DOOR-024'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-cli-102-01',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-D1ROWS',
      taskIds: ['s1v3-CLI-102'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-cli-102-02',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/harness/cli-harness.test.ts -t CLI-102-HOLO-HELP',
      taskIds: ['s1v3-CLI-102'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-013-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door013-limits.e2e.test.ts -t DOOR-013-LIMITS',
      taskIds: ['s1v3-DOOR-013'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-023-01',
      command:
        'pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/door023-runtime-lane.test.ts -t DOOR-023-RUNTIME',
      taskIds: ['s1v3-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-023-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-RETRY',
      taskIds: ['s1v3-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-023-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-ACTIONLINT',
      taskIds: ['s1v3-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-023-04',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door023-lane-config.test.ts -t DOOR-023-BUNDLE',
      taskIds: ['s1v3-DOOR-023'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-007-01',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-issue-secret-once.test.ts -t FLOW-CLIENT01-issue-secret-once',
      taskIds: ['s1v3-DOOR-007'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-007-02',
      command:
        'HOLO_CLI_TARGET=preview pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/preview-unauthorized-management.test.ts -t DOOR-007-unauthorized-management',
      taskIds: ['s1v3-DOOR-007'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-cli-101-01',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-list-clients.test.ts -t FLOW-CLIENT01-list-clients',
      taskIds: ['s1v3-CLI-101'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-005-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY',
      taskIds: ['s1v3-DOOR-005'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-005-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-LAST-USED',
      taskIds: ['s1v3-DOOR-005'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-005-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth-refusal.test.ts -t DOOR-005-REVOKED-REFUSAL',
      taskIds: ['s1v3-DOOR-005'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-008-01',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-one-alone.test.ts -t FLOW-CLIENT01-revoke-one-alone',
      taskIds: ['s1v3-DOOR-008'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-008-02',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-revoke-propagation-bound.test.ts -t FLOW-CLIENT01-revoke-propagation-bound',
      taskIds: ['s1v3-DOOR-008'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-008-03',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-reissue-after-revoke.test.ts -t DOOR-008-reissue-after-revoke',
      taskIds: ['s1v3-DOOR-008'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-010-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER',
      taskIds: ['s1v3-DOOR-010'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-010-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE',
      taskIds: ['s1v3-DOOR-010'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-010-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE',
      taskIds: ['s1v3-DOOR-010'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-006-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-SCOPE-MISSING',
      taskIds: ['s1v3-DOOR-006'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-006-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE',
      taskIds: ['s1v3-DOOR-006'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-006-03',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-RESERVED-REFUSAL',
      taskIds: ['s1v3-DOOR-006'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-017-01',
      command:
        'pnpm vitest run --config packages/archive/tests/harness/cli-vitest.config.ts packages/archive/tests/sprint-01/cli-client-access-journey.test.ts -t J-CLIENT-ACCESS',
      taskIds: ['s1v3-DOOR-017'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-020-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/clients-import-legacy.test.ts -t DOOR-020-IMPORTED-KEY-OPENS-DOOR',
      taskIds: ['s1v3-DOOR-020'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-cfw-007-01',
      command:
        'pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK',
      taskIds: ['s1v3-CFW-007'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-011-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT',
      taskIds: ['s1v3-DOOR-011'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-019-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES',
      taskIds: ['s1v3-DOOR-019'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-012-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE',
      taskIds: ['s1v3-DOOR-012'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-014-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE',
      taskIds: ['s1v3-DOOR-014'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-014-02',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY',
      taskIds: ['s1v3-DOOR-014'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-015-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT',
      taskIds: ['s1v3-DOOR-015'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
    {
      id: 's1v3-door-018-01',
      command:
        'pnpm -C packages/archive exec vitest run tests/sprint-01/door018-reference-flow.e2e.test.ts -t DOOR-018-REFERENCE-FLOW',
      taskIds: ['s1v3-DOOR-018'],
      timeoutMs: 1800000,
      stage: 'verify',
    },
  ],
  checkoutPreparation: {
    command:
      '/Users/justinrich/.nvm/versions/node/v24.14.0/bin/corepack pnpm@9.15.4 install --frozen-lockfile --ignore-scripts && /Users/justinrich/.nvm/versions/node/v24.14.0/bin/corepack pnpm@9.15.4 rebuild @rocicorp/zero-sqlite3 && mkdir -p node_modules/.cache/ship-commander',
    timeoutMs: 900000,
    executables: ['/Users/justinrich/.nvm/versions/node/v24.14.0/bin/corepack'],
    writePaths: ['node_modules/.cache'],
  },
  holdoutRoot: '/Users/justinrich/Projects/holocron-holdouts',
  attempts: 3,
  dispatch: {
    maxToolsPerResponse: 32,
    maxToolsPerDispatch: 400,
    capacity: 1,
    suspendGraceMs: 2000,
  },
  commander: {
    agent: 'commander',
  },
  budget: {
    usd: null,
  },
  contributor: {
    environment: {
      allow: [
        'CI',
        'FLEET_URL',
        'HOLO_DEPLOY_LIVE',
        'HOLO_REVOCATION_LIVE',
        'HOME',
        'LANG',
        'LC_ALL',
        'PATH',
        'SC_SPRINT14_CHECK_ROOT',
        'SC_SPRINT14_SSH_CONFIG',
        'SSH_AUTH_SOCK',
        'TEMP',
        'TMP',
        'TMPDIR',
      ],
    },
  },
};
