import { applyMigrations } from '/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-09-hybrid-search-answers-a-remembered-fragment/LIB09-001/packages/platform/src/db/migrate.ts';
const url = process.env.DATABASE_URL;
const result = await applyMigrations({ databaseUrl: url });
console.log(JSON.stringify({ ok: result.ok, exitCode: result.exitCode, applied: result.migrationsApplied.length, already: result.alreadyApplied.length, tables: result.tableCount, missing: result.missingTables, errors: result.errors.slice(0, 5) }, null, 2));
process.exit(result.exitCode);
