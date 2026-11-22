/**
 * CLEAN-MIGR-02 — one old-side ranking recipe, one search-rows operation.
 *
 * The two production callers of the old system's search read the SAME ordered
 * ranking differently: parity takes the first document id and the unfiltered row
 * count, drafting tests membership anywhere in the first ten. This lane pins
 * that contract on the real exports and on the source edges, then pins the
 * operation the CLI delegates to: file reads, the snapshot's lifetime, document
 * resolution, draft, approval and append live in `search-rows.ts`; the CLI keeps
 * its grammar, its output and its exit mapping.
 *
 * The blank-query case is a real call through `rankOldSystemQuery` with real
 * lazy postgres.js/Drizzle handles: `rrfHybridDocumentSearch` returns before it
 * embeds or runs SQL for a whitespace-only query, so no service is touched. The
 * non-blank ranking and the CLI's successful report/draft paths belong to
 * MOVE-012-SEARCH-ROWS in the integration lane, which uses the private
 * Postgres 18 fixture and the real fleet embed role.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { createDb, createSql } from '../../src/db/client.ts';
import { rankOldSystemQuery } from '../../src/migrate/known-answers.ts';
import { withSearchRowsReport } from '../../src/migrate/search-rows.ts';
import { MIGRATE_EXIT, MigrateError } from '../../src/migrate/source.ts';

const execFileAsync = promisify(execFile);

/** This file → unit → tests → platform → packages → the repository root. */
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../../..');

const KNOWN_ANSWERS = join(REPO_ROOT, 'packages', 'platform', 'src', 'migrate', 'known-answers.ts');
const SEARCH_ROWS = join(REPO_ROOT, 'packages', 'platform', 'src', 'migrate', 'search-rows.ts');
const MIGRATE_CLI = join(REPO_ROOT, 'packages', 'platform', 'src', 'cli', 'commands', 'migrate.ts');

/**
 * The source with its comments removed, so a doc comment that mentions
 * `rrfHybridDocumentSearch` or `withSearchRowsReport` cannot satisfy a check
 * about what the code actually does. String and template contents survive.
 */
function withoutComments(text: string): string {
  let out = '';
  let index = 0;
  type State = 'code' | 'line' | 'block' | 'single' | 'double' | 'template';
  let state: State = 'code';
  while (index < text.length) {
    const character = text[index] as string;
    const next = text[index + 1];
    if (state === 'code') {
      if (character === '/' && next === '/') {
        state = 'line';
        index += 2;
        continue;
      }
      if (character === '/' && next === '*') {
        state = 'block';
        index += 2;
        continue;
      }
      if (character === "'") state = 'single';
      else if (character === '"') state = 'double';
      else if (character === '`') state = 'template';
      out += character;
      index += 1;
      continue;
    }
    if (state === 'line') {
      if (character === '\n') {
        state = 'code';
        out += character;
      }
      index += 1;
      continue;
    }
    if (state === 'block') {
      if (character === '*' && next === '/') {
        state = 'code';
        index += 2;
        continue;
      }
      if (character === '\n') out += character;
      index += 1;
      continue;
    }
    out += character;
    if (character === '\\') {
      const escaped = text[index + 1];
      if (escaped !== undefined) {
        out += escaped;
        index += 2;
        continue;
      }
    }
    if (
      (state === 'single' && character === "'") ||
      (state === 'double' && character === '"') ||
      (state === 'template' && character === '`')
    ) {
      state = 'code';
    }
    index += 1;
  }
  return out;
}

/** One import declaration: its clause, its specifier and whether it is type-only. */
type ModuleImport = {
  readonly clause: string;
  readonly specifier: string;
  readonly typeOnly: boolean;
};

/** Every `import … from '<specifier>'` in a comment-free module. */
function importsOf(code: string): ModuleImport[] {
  const declaration = /\bimport\s+(type\s+)?(?:([\s\S]*?)\s+from\s+)?['"]([^'"]+)['"]/g;
  const imports: ModuleImport[] = [];
  for (const match of code.matchAll(declaration)) {
    imports.push({
      clause: (match[2] ?? '').trim(),
      specifier: match[3] ?? '',
      typeOnly: match[1] !== undefined,
    });
  }
  return imports;
}

/** One top-level function's text, from its declaration to its own closing brace. */
function functionBlock(code: string, name: string): string {
  const start = code.search(new RegExp(`(?:async\\s+)?function\\s+${name}\\s*(?:<[^(]*>\\s*)?\\(`));
  if (start === -1) throw new Error(`the module declares no function ${name}`);
  const end = code.indexOf('\n}\n', start);
  if (end === -1) throw new Error(`function ${name} has no top-level closing brace`);
  return code.slice(start, end + '\n}\n'.length);
}

/** How many times `needle` occurs in `code`. */
function occurrences(code: string, needle: string): number {
  let count = 0;
  let at = code.indexOf(needle);
  while (at !== -1) {
    count += 1;
    at = code.indexOf(needle, at + needle.length);
  }
  return count;
}

/** The real modules, read from this checkout with comments removed. */
function modules(): { known: string; rows: string; cli: string } {
  return {
    known: withoutComments(readFileSync(KNOWN_ANSWERS, 'utf8')),
    rows: withoutComments(readFileSync(SEARCH_ROWS, 'utf8')),
    cli: withoutComments(readFileSync(MIGRATE_CLI, 'utf8')),
  };
}

/** One `bin/holo` call as the operator makes it: exit code and both streams. */
type CliRun = { readonly status: number; readonly stdout: string; readonly stderr: string };

async function runHolo(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>
): Promise<CliRun> {
  try {
    const result = await execFileAsync(join(REPO_ROOT, 'bin', 'holo'), [...args], {
      cwd: REPO_ROOT,
      env,
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
    });
    return { status: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: string; stderr?: string };
    return {
      status: typeof failure.code === 'number' ? failure.code : 70,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

describe('old-side ranking is shared by parity and drafting', () => {
  it('returns the old system’s ordered document ids and short-circuits a blank query', async () => {
    // Real lazy postgres.js/Drizzle handles: nothing connects because the
    // search engine returns before its embed leg and its SQL leg on blank input.
    const databaseUrl = 'postgres://127.0.0.1:1/holocron_migrate_unit_blank_query';
    const sql = createSql(databaseUrl, { max: 1 });
    try {
      const db = createDb(sql);
      const ranked = await rankOldSystemQuery({ db, sql, databaseUrl }, '   \n\t ');
      expect(ranked).toEqual([]);
    } finally {
      await sql.end({ timeout: 5 }).catch(() => undefined);
    }
  });

  it('owns the one migration-specific ranking call and wires both callers to it', () => {
    const { known, rows } = modules();

    // One ranking call across the two modules, owned by known-answers.ts.
    expect(occurrences(known, 'rrfHybridDocumentSearch(')).toBe(1);
    expect(functionBlock(known, 'rankOldSystemQuery')).toContain('rrfHybridDocumentSearch(');
    expect(rows).not.toContain('rrfHybridDocumentSearch');
    expect(rows).not.toContain('fleetEmbed');
    expect(rows).not.toContain('../search/rrf.ts');
    expect(rows).not.toContain('../inference/embed.ts');

    // Parity reads the first id and the unfiltered row count from the shared rank.
    const parity = functionBlock(known, 'runOldAnswers');
    expect(parity).toContain('rankOldSystemQuery(');
    expect(parity).not.toContain('rrfHybridDocumentSearch(');
    expect(parity).toContain('ranked[0]');
    expect(parity).toContain('ranked.length');

    // Drafting asks whether the known document is anywhere in the first ten.
    const drafting = functionBlock(rows, 'draftMeaningAloneRows');
    expect(drafting).toContain('rankOldSystemQuery(');
    expect(drafting).not.toContain('rrfHybridDocumentSearch(');
    expect(drafting).toContain('rankedIds.includes(');
    expect(drafting).toContain('KNOWN_ANSWER_DEPTH');
  });

  it('keeps the value dependency one way: search-rows -> known-answers', () => {
    const { known, rows } = modules();
    const knownImports = importsOf(known);
    const rowsImports = importsOf(rows);

    // Never known-answers -> search-rows.
    expect(knownImports.some((entry) => entry.specifier.includes('search-rows'))).toBe(false);

    // A runtime (not type-only) import of the shared ranker.
    const ranker = rowsImports.find((entry) => entry.clause.includes('rankOldSystemQuery'));
    expect(ranker).toBeDefined();
    expect(ranker?.typeOnly).toBe(false);
    expect(ranker?.specifier).toBe('./known-answers.ts');
  });
});

describe('search-rows delegates after parsing and refuses bad input before opening a snapshot', () => {
  it('refuses an empty searches file before reading candidates or the snapshot', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'clean-migr-02-empty-'));
    try {
      const searchesFile = join(runDir, 'known-answers.json');
      const candidatesFile = join(runDir, 'candidates-absent.json');
      const approvalPath = join(runDir, 'approval-absent.txt');
      const emptyBytes = '[]\n';
      writeFileSync(searchesFile, emptyBytes, 'utf8');

      let consumerCalls = 0;
      let failure: unknown;
      try {
        await withSearchRowsReport(
          {
            snapshot: 'ssh://holocron',
            searchesFile,
            candidatesFile,
            approvalPath,
            approvalDisplayPath: '~/known-answers-approval.txt',
          },
          () => {
            consumerCalls += 1;
            return MIGRATE_EXIT.ok;
          }
        );
      } catch (error) {
        failure = error;
      }

      expect(failure).toBeInstanceOf(MigrateError);
      const refusal = failure as MigrateError;
      expect(refusal.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(refusal.message).toBe(
        `the known-answer file ${searchesFile} holds no searches — no search was run. Add at least one line to that file.`
      );
      expect(consumerCalls).toBe(0);
      expect(readFileSync(searchesFile, 'utf8')).toBe(emptyBytes);
      expect(existsSync(candidatesFile)).toBe(false);
      expect(existsSync(approvalPath)).toBe(false);
    } finally {
      rmSync(runDir, { recursive: true, force: true });
    }
  });

  it('reads candidates before it would open a snapshot, so the file error wins', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'clean-migr-02-candidates-'));
    try {
      const searchesFile = join(runDir, 'known-answers.json');
      const candidatesFile = join(runDir, 'candidates-absent.json');
      const approvalPath = join(runDir, 'approval-absent.txt');
      const rowBytes = `${JSON.stringify([{ query: 'serving economics', document: 'doc-1' }])}\n`;
      writeFileSync(searchesFile, rowBytes, 'utf8');

      let consumerCalls = 0;
      let failure: unknown;
      try {
        await withSearchRowsReport(
          {
            snapshot: 'ssh://holocron',
            searchesFile,
            candidatesFile,
            approvalPath,
            approvalDisplayPath: '~/known-answers-approval.txt',
          },
          () => {
            consumerCalls += 1;
            return MIGRATE_EXIT.ok;
          }
        );
      } catch (error) {
        failure = error;
      }

      expect(failure).toBeInstanceOf(MigrateError);
      const refusal = failure as MigrateError;
      expect(refusal.exitCode).toBe(MIGRATE_EXIT.refused);
      expect(refusal.message).toContain(`cannot read the known-answer file ${candidatesFile}`);
      // The snapshot refusal is what the operation reaches only after both files.
      expect(refusal.message).not.toContain('names the live old system');
      expect(consumerCalls).toBe(0);
      expect(readFileSync(searchesFile, 'utf8')).toBe(rowBytes);
      expect(existsSync(candidatesFile)).toBe(false);
      expect(existsSync(approvalPath)).toBe(false);
    } finally {
      rmSync(runDir, { recursive: true, force: true });
    }
  });

  it('refuses --draft without --candidates through the real CLI before any other flag', async () => {
    const home = mkdtempSync(join(tmpdir(), 'clean-migr-02-cli-'));
    try {
      const result = await runHolo(['migrate', 'search-rows', '--draft'], {
        ...process.env,
        HOME: home,
      });
      expect(result.status).toBe(MIGRATE_EXIT.refused);
      expect(result.stderr).toContain('--draft requires --candidates <file>');
      expect(result.stderr).not.toContain('--snapshot is required');
      expect(result.stderr).not.toContain('--searches is required');
      expect(result.stdout).toBe('');
      expect(existsSync(join(home, 'known-answers-approval.txt'))).toBe(false);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('leaves grammar, output and exit mapping in the CLI and the operation in search-rows', () => {
    const { cli, rows } = modules();
    const handler = functionBlock(cli, 'runSearchRows');

    // Delegation: the handler calls the exported operation.
    expect(handler).toContain('withSearchRowsReport(');
    // The snapshot/query/draft/append sequence is no longer in the CLI.
    expect(handler).not.toContain('openOldSide(');
    expect(handler).not.toContain('draftMeaningAloneRows(');
    expect(handler).not.toContain('appendDraftedRows(');
    expect(handler).not.toContain('reportSearchRows(');
    expect(handler).not.toContain('side.sql');
    expect(handler).not.toContain('from public.documents');
    // The CLI grammar, output shape and exit mapping stay here.
    expect(handler).toContain('--draft requires --candidates <file>');
    expect(handler).toContain('exit_code');
    expect(cli).toContain('run: runSearchRows');

    // The operation owns both file reads, the snapshot, the report and the
    // close; the consumer is called inside try, before close runs in finally.
    const operation = functionBlock(rows, 'withSearchRowsReport');
    expect(operation).toContain('readKnownAnswerFile(request.searchesFile)');
    expect(operation).toContain('readKnownAnswerFile(request.candidatesFile)');
    expect(operation).toContain('openOldSide(request.snapshot)');
    expect(operation).toContain('await side.close()');
    expect(operation).toContain('onReport(');
    expect(operation.indexOf('onReport(')).toBeLessThan(operation.indexOf('await side.close()'));
  });
});
