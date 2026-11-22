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
 * Structure is read from the TypeScript syntax tree, never from text offsets or
 * brace shapes: runtime dependency edges come from import/re-export declarations,
 * and every call check is a `ts.CallExpression` inside the named function. A
 * harmless rename of a local or a reformat therefore cannot break these checks,
 * and a call-shaped string inside a comment cannot satisfy them.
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
import ts from 'typescript';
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
 * One runtime module dependency: an `import`, a re-export, or a dynamic
 * `import()`. Type-only declarations are not runtime dependencies and never
 * appear here, so a reverse type-only import is allowed while a reverse value
 * re-export is caught.
 */
type RuntimeEdge = {
  /** How the dependency is declared. */
  readonly form: 'import' | 're-export' | 'dynamic-import';
  /** The module specifier exactly as the declaration writes it. */
  readonly specifier: string;
  /**
   * The runtime bindings the declaration brings in or sends out. Empty for a
   * side-effect import and for a star re-export.
   */
  readonly names: readonly string[];
};

/** The string a module specifier names, or null when it is not a literal. */
function moduleSpecifierOf(node: ts.ImportDeclaration | ts.ExportDeclaration): string | null {
  if (node.moduleSpecifier === undefined || !ts.isStringLiteral(node.moduleSpecifier)) return null;
  return node.moduleSpecifier.text;
}

/** The runtime edge an import declaration declares, or null when it is type-only. */
function importEdge(node: ts.ImportDeclaration): RuntimeEdge | null {
  const specifier = moduleSpecifierOf(node);
  if (specifier === null) return null;
  const clause = node.importClause;
  // A side-effect import of a module is a runtime dependency with no bindings.
  if (clause === undefined) return { form: 'import', specifier, names: [] };
  if (clause.isTypeOnly) return null;
  const names: string[] = [];
  if (clause.name !== undefined) names.push(clause.name.text);
  const bindings = clause.namedBindings;
  if (bindings !== undefined) {
    if (ts.isNamespaceImport(bindings)) {
      names.push(bindings.name.text);
    } else {
      for (const element of bindings.elements) {
        if (!element.isTypeOnly) names.push(element.name.text);
      }
    }
  }
  // Every specifier type-only and no default binding: not a runtime edge.
  return names.length === 0 ? null : { form: 'import', specifier, names };
}

/** The runtime edge a re-export declares, or null when it is type-only. */
function reExportEdge(node: ts.ExportDeclaration): RuntimeEdge | null {
  if (node.isTypeOnly) return null;
  const specifier = moduleSpecifierOf(node);
  if (specifier === null) return null;
  const clause = node.exportClause;
  // `export * from '…'` sends a runtime namespace on to the importer.
  if (clause === undefined) return { form: 're-export', specifier, names: [] };
  if (ts.isNamespaceExport(clause)) {
    return { form: 're-export', specifier, names: [clause.name.text] };
  }
  const names = clause.elements
    .filter((element) => !element.isTypeOnly)
    .map((element) => element.name.text);
  // Every specifier type-only: not a runtime edge.
  return names.length === 0 ? null : { form: 're-export', specifier, names };
}

/**
 * Every runtime module dependency the TypeScript syntax tree of `sourceText`
 * declares — from `import`, re-export and dynamic `import()` forms alike.
 * Comments and string contents are not syntax, so they can never satisfy or
 * trip a check here.
 */
function runtimeEdges(sourceText: string, fileName = 'module.ts'): RuntimeEdge[] {
  const source = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const edges: RuntimeEdge[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const edge = importEdge(node);
      if (edge !== null) edges.push(edge);
    } else if (ts.isExportDeclaration(node)) {
      const edge = reExportEdge(node);
      if (edge !== null) edges.push(edge);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [target] = node.arguments;
      if (target !== undefined && ts.isStringLiteral(target)) {
        edges.push({ form: 'dynamic-import', specifier: target.text, names: [] });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return edges;
}

/** True when a specifier names the search-rows module, with or without its extension. */
function namesSearchRows(specifier: string): boolean {
  return specifier === './search-rows.ts' || specifier === './search-rows';
}

/** The runtime edges the real module at `filePath` declares. */
function runtimeEdgesOf(filePath: string): RuntimeEdge[] {
  return runtimeEdges(readFileSync(filePath, 'utf8'), filePath);
}

/** One real module of this checkout, held as a syntax tree. */
type ParsedModule = {
  readonly file: string;
  readonly source: ts.SourceFile;
};

/** Parse one real module: comments and formatting stop mattering below. */
function parseModule(filePath: string): ParsedModule {
  return {
    file: filePath,
    source: ts.createSourceFile(
      filePath,
      readFileSync(filePath, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    ),
  };
}

/** The one top-level `function` declaration the module gives `name`. */
function functionDeclaration(module: ParsedModule, name: string): ts.FunctionDeclaration {
  const declarations = module.source.statements.filter(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === name
  );
  const [declaration] = declarations;
  if (declaration === undefined || declarations.length !== 1) {
    throw new Error(
      `${module.file} declares ${declarations.length} top-level functions named ${name}; expected exactly 1`
    );
  }
  return declaration;
}

/** The name a call is written with: `foo`, `side.close`, or `a.b.c`. */
function calleeName(expression: ts.Expression): string | null {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) {
    const owner = calleeName(expression.expression);
    return owner === null ? expression.name.text : `${owner}.${expression.name.text}`;
  }
  return null;
}

/** One call expression: what it calls and where it starts. */
type CallSite = { readonly name: string; readonly at: number };

/** Every call expression inside `node`, in source order. */
function callsIn(node: ts.Node): CallSite[] {
  const calls: CallSite[] = [];
  const visit = (child: ts.Node): void => {
    if (ts.isCallExpression(child)) {
      const name = calleeName(child.expression);
      if (name !== null) calls.push({ name, at: child.getStart() });
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return calls;
}

/** The names one top-level function's body calls, in source order. */
function callNamesIn(module: ParsedModule, functionName: string): string[] {
  return callsIn(functionDeclaration(module, functionName)).map((call) => call.name);
}

/** How many calls named `name` the module makes anywhere. */
function callCount(module: ParsedModule, name: string): number {
  return callsIn(module.source).filter((call) => call.name === name).length;
}

/** How many calls named `name` one function's body makes. */
function callCountIn(module: ParsedModule, functionName: string, name: string): number {
  const calls = callsIn(functionDeclaration(module, functionName));
  return calls.filter((call) => call.name === name).length;
}

/** Where one function's body first calls `name`; throws when it never does. */
function firstCallAt(module: ParsedModule, functionName: string, name: string): number {
  const calls = callsIn(functionDeclaration(module, functionName)).filter(
    (call) => call.name === name
  );
  const [first] = calls;
  if (first === undefined) throw new Error(`${functionName} never calls ${name}`);
  return first.at;
}

/** Every string literal written inside `node`. */
function stringLiteralsIn(node: ts.Node): string[] {
  const literals: string[] = [];
  const visit = (child: ts.Node): void => {
    if (ts.isStringLiteral(child)) literals.push(child.text);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return literals;
}

/** Every property name written in an object literal inside `node`. */
function objectPropertyNamesIn(node: ts.Node): string[] {
  const names: string[] = [];
  const visit = (child: ts.Node): void => {
    if (ts.isPropertyAssignment(child)) {
      const { name } = child;
      if (ts.isIdentifier(name) || ts.isStringLiteral(name)) names.push(name.text);
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return names;
}

/** True when the module wires a subcommand's `run` to the named function. */
function registersRun(module: ParsedModule, functionName: string): boolean {
  let found = false;
  const visit = (child: ts.Node): void => {
    if (
      ts.isPropertyAssignment(child) &&
      ts.isIdentifier(child.name) &&
      child.name.text === 'run' &&
      ts.isIdentifier(child.initializer) &&
      child.initializer.text === functionName
    ) {
      found = true;
    }
    ts.forEachChild(child, visit);
  };
  visit(module.source);
  return found;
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
    const known = parseModule(KNOWN_ANSWERS);
    const rows = parseModule(SEARCH_ROWS);

    // One ranking call across the two modules, owned by known-answers.ts.
    expect(callCount(known, 'rrfHybridDocumentSearch')).toBe(1);
    expect(callCountIn(known, 'rankOldSystemQuery', 'rrfHybridDocumentSearch')).toBe(1);
    expect(callCount(rows, 'rrfHybridDocumentSearch')).toBe(0);
    expect(callCount(rows, 'fleetEmbed')).toBe(0);

    // Both production callers go through the shared rank; neither re-ranks.
    expect(callNamesIn(known, 'runOldAnswers')).toContain('rankOldSystemQuery');
    expect(callNamesIn(known, 'runOldAnswers')).not.toContain('rrfHybridDocumentSearch');
    expect(callNamesIn(rows, 'draftMeaningAloneRows')).toContain('rankOldSystemQuery');
    expect(callNamesIn(rows, 'draftMeaningAloneRows')).not.toContain('rrfHybridDocumentSearch');
  });

  it('keeps the value dependency one way: search-rows -> known-answers', () => {
    const knownEdges = runtimeEdgesOf(KNOWN_ANSWERS);
    const rowsEdges = runtimeEdgesOf(SEARCH_ROWS);

    // Never known-answers -> search-rows, in any runtime form: an import, a
    // re-export or a dynamic import. A type-only reverse edge is not a value
    // dependency and is deliberately not reported.
    expect(knownEdges.filter((edge) => namesSearchRows(edge.specifier))).toEqual([]);

    // A runtime (not type-only) import of the shared ranker.
    const ranker = rowsEdges.filter(
      (edge) => edge.form === 'import' && edge.names.includes('rankOldSystemQuery')
    );
    expect(ranker).toHaveLength(1);
    expect(ranker[0]?.specifier).toBe('./known-answers.ts');

    // The search engine and the fleet embedder stay known-answers' dependencies.
    for (const specifier of ['../search/rrf.ts', '../inference/embed.ts']) {
      expect(rowsEdges.filter((edge) => edge.specifier === specifier)).toEqual([]);
    }
    const dependencyNames = rowsEdges.flatMap((edge) => edge.names);
    expect(dependencyNames).not.toContain('rrfHybridDocumentSearch');
    expect(dependencyNames).not.toContain('fleetEmbed');
  });
});

describe('runtime module edges are read from the syntax tree', () => {
  it('reports value imports and re-exports and ignores type-only ones', () => {
    const valueReExports = runtimeEdges(
      ["export { foo } from './search-rows.ts';", "export * from './search-rows.ts';"].join('\n')
    );
    expect(valueReExports).toEqual([
      { form: 're-export', specifier: './search-rows.ts', names: ['foo'] },
      { form: 're-export', specifier: './search-rows.ts', names: [] },
    ]);

    const typeOnly = runtimeEdges(
      [
        "import type { Foo } from './search-rows.ts';",
        "import { type Foo } from './search-rows.ts';",
        "export type { Foo } from './search-rows.ts';",
        "export { type Foo } from './search-rows.ts';",
      ].join('\n')
    );
    expect(typeOnly).toEqual([]);

    const mixed = runtimeEdges(
      "import { type Foo, rankOldSystemQuery } from './known-answers.ts';"
    );
    expect(mixed).toEqual([
      { form: 'import', specifier: './known-answers.ts', names: ['rankOldSystemQuery'] },
    ]);

    // A reverse type-only import is allowed; a reverse value re-export is caught.
    const allowedReverse = runtimeEdges(
      "import type { MeaningSearchSide } from './search-rows.ts';"
    );
    expect(allowedReverse.filter((edge) => namesSearchRows(edge.specifier))).toEqual([]);
    const caughtReverse = runtimeEdges("export { rankOldSystemQuery } from './search-rows.ts';");
    expect(caughtReverse.filter((edge) => namesSearchRows(edge.specifier))).toHaveLength(1);

    // Comments and ordinary strings are not module declarations.
    const textOnly = runtimeEdges(
      `// import { x } from './search-rows.ts'\nconst note = "import { x } from './search-rows.ts'";`
    );
    expect(textOnly).toEqual([]);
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
    const cli = parseModule(MIGRATE_CLI);
    const rows = parseModule(SEARCH_ROWS);

    // Delegation: the handler calls the exported operation, and none of the
    // steps the operation now owns.
    expect(callNamesIn(cli, 'runSearchRows')).toContain('withSearchRowsReport');
    for (const moved of [
      'openOldSide',
      'draftMeaningAloneRows',
      'appendDraftedRows',
      'reportSearchRows',
    ]) {
      expect(callNamesIn(cli, 'runSearchRows')).not.toContain(moved);
    }

    // The CLI keeps its own grammar sentence and its JSON wire shape.
    const handler = functionDeclaration(cli, 'runSearchRows');
    expect(stringLiteralsIn(handler)).toContain(
      '--draft requires --candidates <file> naming the planner-drafted queries and documents — no row was written.'
    );
    expect(objectPropertyNamesIn(handler)).toContain('exit_code');
    expect(registersRun(cli, 'runSearchRows')).toBe(true);

    // The operation owns both file reads, the snapshot, the draft, the append
    // and the close; it reports before the append and closes last.
    const operationCalls = callNamesIn(rows, 'withSearchRowsReport');
    expect(operationCalls.filter((name) => name === 'readKnownAnswerFile')).toHaveLength(2);
    expect(operationCalls).toContain('openOldSide');
    expect(operationCalls).toContain('draftMeaningAloneRows');
    expect(operationCalls).toContain('reportSearchRows');
    expect(operationCalls).toContain('appendDraftedRows');
    expect(operationCalls).toContain('onReport');
    expect(operationCalls).toContain('side.close');
    expect(firstCallAt(rows, 'withSearchRowsReport', 'reportSearchRows')).toBeLessThan(
      firstCallAt(rows, 'withSearchRowsReport', 'appendDraftedRows')
    );
    expect(firstCallAt(rows, 'withSearchRowsReport', 'appendDraftedRows')).toBeLessThan(
      firstCallAt(rows, 'withSearchRowsReport', 'onReport')
    );
    expect(firstCallAt(rows, 'withSearchRowsReport', 'onReport')).toBeLessThan(
      firstCallAt(rows, 'withSearchRowsReport', 'side.close')
    );
  });
});
