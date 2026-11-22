import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
/** This file → unit → tests → platform → packages → repo root. */
const REPO_ROOT = resolve(HERE, '../../../..');

/** The read-only outcome registry this run resolves every declared path from. */
const MANIFEST_PATH = join(
  REPO_ROOT,
  '.spec',
  'outcomes',
  'oc-move-known-worked',
  'human-flows.json'
);

/** The outcome's evidence root, exactly as the manifest spells it (relative). */
const REGISTERED_EVIDENCE_ROOT = '.tmp/oc-move-known-worked/e2e-evidence';

/** The candidate CLI every migration replay wrapper must pin. */
const CANDIDATE_CLI = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');

/** The four flows this repair owns. */
const OWNED_FLOWS = [
  'FLOW-MIGR01-inventory-before-move',
  'FLOW-MIGR01-counts-side-by-side',
  'FLOW-MIGR01-mismatch-holds',
  'FLOW-MIGR01-share-links-carried',
] as const;

/** The producer file each owned flow is written by. */
const OWNED_PRODUCERS: Readonly<Record<(typeof OWNED_FLOWS)[number], string>> = {
  'FLOW-MIGR01-inventory-before-move':
    'packages/platform/tests/integration/migrate/inventory.test.ts',
  'FLOW-MIGR01-counts-side-by-side': 'packages/platform/tests/integration/migrate/counts.test.ts',
  'FLOW-MIGR01-mismatch-holds': 'packages/platform/tests/integration/migrate/counts.test.ts',
  'FLOW-MIGR01-share-links-carried':
    'packages/platform/tests/integration/migrate/share-links.test.ts',
};

/** The fixture harness both indirect seed children launch through. */
const FIXTURE_WORLD = 'packages/platform/tests/integration/migrate/harness/fixture-world.ts';

type ManifestFlow = {
  readonly id: string;
  readonly test: string;
  readonly artifact: string;
  readonly run_cmd: string;
};

type Manifest = { readonly flows: readonly ManifestFlow[] };

function readManifest(): Manifest {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
}

// This is a deliberately bounded static check. Unsupported expressions do not prove a path
// or an environment. The integration tests exercise the resolved producers themselves.
const UNKNOWN = Symbol('unresolved');
const ABSENT = Symbol('absent property');
type Value = string | typeof UNKNOWN | typeof ABSENT;
type Frame = ReadonlyMap<ts.ParameterDeclaration, (keys: string[]) => Value>;
const empty: Frame = new Map();

function nodes<T extends ts.Node>(
  root: ts.Node,
  accept: (node: ts.Node) => node is T,
  stopAtFunctions = false
): T[] {
  const found: T[] = [];
  function visit(node: ts.Node) {
    if (accept(node)) found.push(node);
    if (node !== root && stopAtFunctions && ts.isFunctionLike(node)) return;
    ts.forEachChild(node, visit);
  }
  visit(root);
  return found;
}

function agree(values: Value[]): Value {
  const first = values[0];
  return first !== undefined && values.every((value) => value === first) ? first : UNKNOWN;
}

function returned(fn: ts.FunctionLikeDeclaration): ts.Expression[] {
  if (!fn.body) return [];
  if (!ts.isBlock(fn.body)) return [fn.body];
  return nodes(fn.body, ts.isReturnStatement, true).flatMap((node) =>
    node.expression ? [node.expression] : []
  );
}

function inspect(file: string, source = readFileSync(file, 'utf8')) {
  const fixture = join(REPO_ROOT, FIXTURE_WORLD);
  const files = new Map([
    [
      fixture,
      ts.createSourceFile(fixture, readFileSync(fixture, 'utf8'), ts.ScriptTarget.Latest, true),
    ],
    [file, ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)],
  ]);
  // Let TypeScript bind lexical names (including shadowed locals); never load or run the test.
  const options = { noLib: true, noResolve: true };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = (name) => files.get(name);
  const program = ts.createProgram([...files.keys()], options, host);
  const checker = program.getTypeChecker();
  const tree = files.get(file);
  if (!tree) throw new Error('missing producer');
  const allCalls = [...files.values()].flatMap((unit) => nodes(unit, ts.isCallExpression));
  const calls = allCalls.filter((call) => call.getSourceFile() === tree);
  function declaration(node: ts.Node) {
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? checker.getShorthandAssignmentValueSymbol(node.parent)
      : checker.getSymbolAtLocation(node);
    return symbol?.valueDeclaration ?? symbol?.declarations?.[0];
  }

  function target(call: ts.CallExpression) {
    const expr = call.expression;
    const decl = declaration(expr);
    if (decl && ts.isFunctionDeclaration(decl)) return decl;
    if (decl && ts.isImportSpecifier(decl)) {
      const imported = decl.parent.parent.parent;
      if (
        ts.isImportDeclaration(imported) &&
        ts.isStringLiteral(imported.moduleSpecifier) &&
        resolve(dirname(call.getSourceFile().fileName), imported.moduleSpecifier.text) === fixture
      ) {
        const name = (decl.propertyName ?? decl.name).text;
        return files
          .get(fixture)
          ?.statements.filter(ts.isFunctionDeclaration)
          .find((fn) => fn.name?.text === name);
      }
    }
    return undefined;
  }

  // Recognize the bounded loop used by the CLI and its fixture harness. A different
  // loop cannot establish that inherited PostgreSQL settings have been removed.
  function pgSweep(loop: ts.Node | undefined, env: string) {
    if (!loop || !ts.isForOfStatement(loop) || !ts.isVariableDeclarationList(loop.initializer))
      return false;
    const key = loop.initializer.declarations[0]?.name.getText();
    if (!key) return false;
    return (
      loop.getText().replace(/\s/g, '') ===
      `for(const${key}ofObject.keys(${env})){if(/^PG[A-Z]/.test(${key}))delete${env}[${key}];}`
    );
  }
  function sweepsArgument(call: ts.CallExpression) {
    const fn = target(call);
    const name = fn?.parameters[0]?.name.getText();
    return name && fn?.body?.statements.length === 1 && pgSweep(fn.body.statements[0], name);
  }

  // Resolve Node imports by lexical declaration, not by the spelling at a call.
  function importedMember(expr: ts.Expression | undefined, depth = 0): string | undefined {
    if (!expr || depth > 24) return undefined;
    if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr))
      return importedMember(expr.expression, depth + 1);
    if (ts.isPropertyAccessExpression(expr)) {
      const owner = importedMember(expr.expression, depth + 1);
      return owner && `${owner}.${expr.name.text}`;
    }
    if (ts.isCallExpression(expr)) {
      if (importedMember(expr.expression, depth + 1) === 'node:util.promisify')
        return importedMember(expr.arguments[0], depth + 1);
      return undefined;
    }
    const decl = declaration(expr);
    if (!decl) return undefined;
    if (ts.isNamespaceImport(decl) || ts.isImportClause(decl) || ts.isImportSpecifier(decl)) {
      const imported = ts.findAncestor(decl, ts.isImportDeclaration);
      if (!imported || !ts.isStringLiteral(imported.moduleSpecifier)) return undefined;
      const module = imported.moduleSpecifier.text.replace(/^(child_process|util)$/, 'node:$1');
      return ts.isImportSpecifier(decl)
        ? `${module}.${(decl.propertyName ?? decl.name).text}`
        : module;
    }
    if (ts.isVariableDeclaration(decl)) return importedMember(decl.initializer, depth + 1);
    if (ts.isBindingElement(decl) && ts.isObjectBindingPattern(decl.parent)) {
      const owner = decl.parent.parent;
      const prop = decl.propertyName ?? decl.name;
      if (ts.isVariableDeclaration(owner) && (ts.isIdentifier(prop) || ts.isStringLiteral(prop))) {
        const module = importedMember(owner.initializer, depth + 1);
        return module && `${module}.${prop.text}`;
      }
    }
    return undefined;
  }
  const launchers = new Set(
    ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork'].map(
      (name) => `node:child_process.${name}`
    )
  );
  const launches = new Set(
    allCalls.filter((call) => launchers.has(importedMember(call.expression) ?? ''))
  );

  function address(node: ts.Expression, hops = 0): { root?: ts.Declaration; fields: string[] } {
    if (hops > 16) return { fields: [] };
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
      return address(node.expression, hops + 1);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const owner = address(node.expression, hops + 1);
      const field = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : ts.isStringLiteralLike(node.argumentExpression)
          ? node.argumentExpression.text
          : '*';
      return { root: owner.root, fields: [...owner.fields, field] };
    }
    const root = ts.isIdentifier(node) ? declaration(node) : undefined;
    if (
      root &&
      ts.isVariableDeclaration(root) &&
      ts.isVariableDeclarationList(root.parent) &&
      (root.parent.flags & ts.NodeFlags.Const) !== 0 &&
      root.initializer &&
      (ts.isIdentifier(root.initializer) || ts.isPropertyAccessExpression(root.initializer))
    )
      return address(root.initializer, hops + 1);
    return { root, fields: [] };
  }

  // Keep writes in source order. Conditions cannot establish a different definite value.
  type Update = ts.PrefixUnaryExpression | ts.PostfixUnaryExpression;
  function isUpdate(node: ts.Node): node is Update {
    return (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)
    );
  }
  const mutations = [...files.values()].flatMap((unit) =>
    nodes(
      unit,
      (n): n is ts.BinaryExpression | ts.DeleteExpression | ts.CallExpression | Update =>
        ts.isCallExpression(n) ||
        ts.isDeleteExpression(n) ||
        isUpdate(n) ||
        (ts.isBinaryExpression(n) &&
          n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          n.operatorToken.kind <= ts.SyntaxKind.LastAssignment)
    )
  );
  function isObjectKeys(call: ts.CallExpression) {
    return (
      ts.isPropertyAccessExpression(call.expression) &&
      call.expression.name.text === 'keys' &&
      call.expression.expression.getText() === 'Object' &&
      !declaration(call.expression.expression)
    );
  }

  // A known wrapper can borrow an environment only if its parameter is read-only
  // all the way to the child. No such assumption is safe for an unknown callee.
  function readOnlyCall(
    call: ts.CallExpression,
    index: number,
    seen = new Set<ts.Node>()
  ): boolean {
    if (launches.has(call) || isObjectKeys(call)) return true;
    const fn = target(call);
    const param = fn?.parameters[index];
    const body = fn?.body;
    if (!body || !param || seen.has(param)) return false;
    const next = new Set([...seen, param]);
    // Treat each escape as unsafe, unless we understand how the borrower uses it.
    // A local alias (even a let) still references the same object until reassigned.
    const refs = nodes(body, ts.isIdentifier);
    function readsOnly(binding: ts.Declaration, aliases: Set<ts.Node>): boolean {
      if (aliases.has(binding)) return false;
      const visited = new Set([...aliases, binding]);
      return refs.every((ref) => {
        if (ref.parent === binding || declaration(ref) !== binding) return true;
        const parent = ref.parent;
        if (ts.isSpreadAssignment(parent)) return true;
        if (ts.isVariableDeclaration(parent) && parent.initializer === ref)
          return readsOnly(parent, visited);
        if (
          ts.isBinaryExpression(parent) &&
          parent.left === ref &&
          parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
        )
          return true; // rebinds the local; it does not mutate the object
        if (ts.isPropertyAccessExpression(parent) && parent.expression === ref) {
          const use = parent.parent;
          return (
            !ts.isDeleteExpression(use) &&
            !isUpdate(use) &&
            !(
              ts.isBinaryExpression(use) &&
              use.left === parent &&
              use.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
              use.operatorToken.kind <= ts.SyntaxKind.LastAssignment
            )
          );
        }
        if (ts.isCallExpression(parent))
          return readOnlyCall(parent, parent.arguments.indexOf(ref), next);
        if (ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent)) {
          const options = parent.parent;
          const launch = options.parent;
          return (
            parent.name.getText() === 'env' &&
            ts.isCallExpression(launch) &&
            launches.has(launch) &&
            launch.arguments[2] === options
          );
        }
        return false;
      });
    }
    return readsOnly(param, new Set());
  }
  function bind(
    fn: ts.FunctionLikeDeclaration,
    call: ts.CallExpression,
    frame: Frame,
    depth: number
  ) {
    const next = new Map(frame);
    fn.parameters.forEach((param, index) => {
      next.set(param, (keys) => {
        const arg = call.arguments[index];
        return arg && arg.getText() !== 'undefined'
          ? value(arg, keys, frame, depth + 1)
          : value(param.initializer, keys, next, depth + 1);
      });
    });
    return next;
  }

  function value(
    expr: ts.Expression | undefined,
    keys: string[] = [],
    frame: Frame = empty,
    depth = 0,
    use: ts.Node | undefined = expr
  ): Value {
    if (!expr || depth > 48) return UNKNOWN;
    const sub = (n: ts.Expression | undefined, k = keys, at = use) =>
      value(n, k, frame, depth + 1, at);
    if (
      ts.isParenthesizedExpression(expr) ||
      ts.isAsExpression(expr) ||
      ts.isNonNullExpression(expr)
    )
      return sub(expr.expression);
    if (ts.isStringLiteralLike(expr)) return keys.length ? UNKNOWN : expr.text;
    if (ts.isTemplateExpression(expr) && !keys.length) {
      let out = expr.head.text;
      for (const span of expr.templateSpans) {
        const part = sub(span.expression);
        if (typeof part !== 'string') return UNKNOWN;
        out += part + span.literal.text;
      }
      return out;
    }
    if (ts.isConditionalExpression(expr)) return agree([sub(expr.whenTrue), sub(expr.whenFalse)]);
    if (ts.isPropertyAccessExpression(expr)) {
      if (!keys.length && ts.isMetaProperty(expr.expression)) {
        if (expr.name.text === 'dirname') return dirname(expr.getSourceFile().fileName);
        if (expr.name.text === 'url') return pathToFileURL(expr.getSourceFile().fileName).href;
      }
      return sub(expr.expression, [expr.name.text, ...keys]);
    }
    if (ts.isObjectLiteralExpression(expr)) {
      const [key, ...rest] = keys;
      if (key === undefined) return UNKNOWN;
      for (const prop of [...expr.properties].reverse()) {
        if (ts.isSpreadAssignment(prop)) {
          // Resolve the top-level property first: an existing object with a missing
          // nested property still shadows an earlier object of the same name.
          const result = sub(prop.expression, keys, prop);
          if (result !== ABSENT) return result;
          if (rest.length && sub(prop.expression, [key], prop) !== ABSENT) return ABSENT;
        } else if (!prop.name || ts.isComputedPropertyName(prop.name)) return UNKNOWN;
        else if (
          (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
          prop.name.text === key
        ) {
          if (ts.isPropertyAssignment(prop)) return sub(prop.initializer, rest);
          if (ts.isShorthandPropertyAssignment(prop)) return sub(prop.name, rest);
          return UNKNOWN;
        }
      }
      return ABSENT;
    }
    if (ts.isCallExpression(expr)) {
      const name = expr.expression.getText();
      if (['join', 'resolve', 'dirname', 'fileURLToPath'].includes(name) && !keys.length) {
        const args = expr.arguments.map((arg) => sub(arg, []));
        if (!args.every((arg): arg is string => typeof arg === 'string')) return UNKNOWN;
        if (name === 'join') return join(...args);
        if (name === 'resolve') return resolve(...args);
        if (!args[0]) return UNKNOWN;
        return name === 'dirname' ? dirname(args[0]) : fileURLToPath(args[0]);
      }
      let callee: ts.Expression = expr.expression;
      while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      const fn = ts.isArrowFunction(callee) ? callee : target(expr);
      if (!fn) return UNKNOWN;
      const next = bind(fn, expr, frame, depth);
      return agree(returned(fn).map((result) => value(result, keys, next, depth + 1)));
    }
    if (!ts.isIdentifier(expr)) return UNKNOWN;
    const decl = declaration(expr);
    if (!decl) return UNKNOWN;
    let current: Value;
    if (ts.isVariableDeclaration(decl)) current = sub(decl.initializer);
    else if (ts.isParameter(decl)) {
      const bound = frame.get(decl);
      if (bound) current = bound(keys);
      else {
        const fn = decl.parent;
        if (!ts.isFunctionDeclaration(fn)) return UNKNOWN;
        const callers = allCalls.filter((c) => target(c) === fn);
        current = agree(callers.map((c) => bind(fn, c, frame, depth).get(decl)?.(keys) ?? UNKNOWN));
      }
    } else return UNKNOWN;
    // Follow simple const aliases by identity. Mutating an alias after object
    // construction changes the same object the child receives.
    const origin = address(expr);
    const conditional = (op: ts.Node) =>
      ts.findAncestor(op, (scope) =>
        ts.isFunctionLike(scope)
          ? 'quit'
          : ts.isIfStatement(scope) || ts.isIterationStatement(scope, false)
      ) !== undefined;
    for (const op of mutations) {
      if (
        op.getSourceFile() !== expr.getSourceFile() ||
        op.pos <= decl.pos ||
        op.end > (use ?? expr).pos
      )
        continue;
      if (ts.isCallExpression(op)) {
        if (!keys.length || !origin.root) continue;
        for (const [index, arg] of op.arguments.entries()) {
          const ref = address(arg);
          if (
            ref.root !== origin.root ||
            ref.fields.length >= keys.length ||
            !ref.fields.every((field, i) => field === '*' || field === keys[i])
          )
            continue;
          if (index === 0 && sweepsArgument(op)) {
            if (keys[0]?.startsWith('PG'))
              current = conditional(op) ? agree([current, ABSENT]) : ABSENT;
          } else if (!readOnlyCall(op, index)) return UNKNOWN;
        }
        continue;
      }
      const lhs = ts.isDeleteExpression(op) ? op.expression : isUpdate(op) ? op.operand : op.left;
      const changed = address(lhs);
      if (!origin.root || changed.root !== origin.root) continue;
      const fields = changed.fields;
      if (fields.some((field, index) => field !== '*' && field !== keys[index])) continue;
      if (fields.includes('*')) {
        const loop = ts.findAncestor(op, ts.isForOfStatement);
        if (
          ts.isDeleteExpression(op) &&
          ts.isElementAccessExpression(lhs) &&
          pgSweep(loop, lhs.expression.getText())
        ) {
          if (keys[0]?.startsWith('PG'))
            current = conditional(loop?.parent ?? op) ? agree([current, ABSENT]) : ABSENT;
        } else current = UNKNOWN;
        continue;
      }
      const updated = ts.isDeleteExpression(op)
        ? ABSENT
        : ts.isBinaryExpression(op) && op.operatorToken.kind === ts.SyntaxKind.EqualsToken
          ? sub(op.right, keys.slice(fields.length))
          : UNKNOWN;
      current = conditional(op) ? agree([current, updated]) : updated;
    }
    return current;
  }
  const writerNames = new Set(['writeArtifact', 'writeFlowArtifact']);
  function writes(selector: string): string[] {
    const paths = new Set<string>();
    function visit(root: ts.Node, frame: Frame, writer: boolean, chain: Set<ts.Node>) {
      for (const call of nodes(root, ts.isCallExpression, true)) {
        if (call.expression.getText() === 'writeFileSync') {
          const path = value(call.arguments[0], [], frame);
          // Helpers also write scratch files. Evidence writers (including the
          // inline share serializer) must resolve even if their path is wrong.
          if (
            writer ||
            call.arguments[1]?.getText() === 'serialized' ||
            (typeof path === 'string' && path.includes('/e2e-evidence/'))
          ) {
            paths.add(typeof path === 'string' ? relative(REPO_ROOT, path) : '<unresolved write>');
          }
        } else {
          const fn = target(call);
          if (!fn?.body || chain.has(fn) || fn.getSourceFile() !== tree) continue;
          visit(
            fn.body,
            bind(fn, call, frame, 0),
            writer || writerNames.has(fn.name?.text ?? ''),
            new Set([...chain, fn])
          );
        }
      }
    }
    for (const test of calls.filter((c) => c.expression.getText() === 'it')) {
      const names = [value(test.arguments[0])];
      for (let p = test.parent; p; p = p.parent) {
        if (ts.isCallExpression(p) && p.expression.getText() === 'describe')
          names.unshift(value(p.arguments[0]));
      }
      if (
        !names
          .filter((n): n is string => typeof n === 'string')
          .join(' ')
          .includes(selector)
      )
        continue;
      const cb = test.arguments.find(ts.isArrowFunction);
      if (cb) visit(cb.body, empty, false, new Set());
    }
    return [...paths];
  }

  function pinned(expr: ts.Expression | undefined, prefix: string[] = []) {
    return (
      value(expr, [...prefix, 'HOLO_CLI']) === CANDIDATE_CLI &&
      ['HOLO_PRIMARY_ROOT', 'HOLO_REPO_ROOT', 'HOLO_MIGRATIONS_DIR', 'PGSERVICE'].every(
        (key) => value(expr, [...prefix, key]) === ABSENT
      )
    );
  }
  // Account for every process launch. Only known non-CLI tools may be ignored;
  // an unresolved executable is not evidence that this is a different tool.
  const wranglers = new Set([
    join(REPO_ROOT, 'node_modules/.bin/wrangler'),
    join(REPO_ROOT, 'packages/archive/node_modules/.bin/wrangler'),
  ]);
  function nonCli(exe: ts.Expression | undefined, depth = 0): boolean {
    if (!exe || depth > 12) return false;
    const path = value(exe);
    if (typeof path === 'string') return wranglers.has(path) || path === 'rg';
    if (exe.getText() === 'process.execPath') return true;
    if (ts.isConditionalExpression(exe))
      return nonCli(exe.whenTrue, depth + 1) && nonCli(exe.whenFalse, depth + 1);
    if (!ts.isCallExpression(exe)) return false;
    if (
      importedMember(exe.expression) === '../../../src/migrate/local-cluster.ts.pgTool' &&
      value(exe.arguments[0]) === 'psql'
    )
      return true;
    const fn = target(exe);
    const exits = fn ? returned(fn) : [];
    return exits.length > 0 && exits.every((exit) => nonCli(exit, depth + 1));
  }

  const cliCalls = calls.filter((call) => launches.has(call) && !nonCli(call.arguments[0]));
  function unpinned() {
    const problems: string[] = [];
    if (!cliCalls.length) problems.push('no candidate CLI launch');
    for (const call of cliCalls) {
      const exe = value(call.arguments[0]);
      if (
        (exe !== join(REPO_ROOT, 'bin/holo') && exe !== CANDIDATE_CLI) ||
        !pinned(call.arguments[2], ['env'])
      )
        problems.push(
          `unresolved executable or environment at line ${call.getSourceFile().getLineAndCharacterOfPosition(call.getStart()).line + 1}`
        );
    }
    for (const call of calls.filter((c) => c.expression.getText() === 'buildFixtureWorld')) {
      if (!pinned(call.arguments[1], ['env'])) problems.push('fixture world without pinned env');
    }
    return problems;
  }
  return { writes, unpinned };
}

function selectorOf(flow: ManifestFlow) {
  const selector = /-t\s+"([^"]+)"/.exec(flow.run_cmd)?.[1];
  if (!selector) throw new Error(`${flow.id} has no registered test selector`);
  return selector;
}

function check(flow: ManifestFlow) {
  const model = inspect(join(REPO_ROOT, flow.test));
  expect(flow.artifact).toBe(join(REGISTERED_EVIDENCE_ROOT, `${flow.id}.json`));
  expect(model.writes(selectorOf(flow)), flow.run_cmd).toEqual([flow.artifact]);
  expect(model.unpinned(), flow.test).toEqual([]);
}
const manifest = readManifest();
const countsFile = join(REPO_ROOT, OWNED_PRODUCERS['FLOW-MIGR01-mismatch-holds']);
const counts = readFileSync(countsFile, 'utf8');
const countsId = 'FLOW-MIGR01-counts-side-by-side';
const mismatchId = 'FLOW-MIGR01-mismatch-holds';
const mismatchArtifact = join(REGISTERED_EVIDENCE_ROOT, `${mismatchId}.json`);

function mutate(source: string, from: string, to: string) {
  const changed = source.replace(from, to);
  expect(changed).not.toBe(source);
  return changed;
}

describe('FIX-RH-04 owned flow evidence', () => {
  for (const id of OWNED_FLOWS) {
    it(`FIX-RH-04 resolves the final write and CLI environment for ${id}`, () => {
      const flow = manifest.flows.find((row) => row.id === id);
      if (!flow) throw new Error(`Missing registry entry for ${id}`);
      expect(flow.test).toBe(OWNED_PRODUCERS[id]);
      if (id === countsId || id === mismatchId) expect(selectorOf(flow)).toBe(id);
      check(flow);
    });
  }

  it('FIX-RH-04 follows the actual argument through the downstream writer', () => {
    const changed = mutate(
      counts,
      'writeArtifact(flow, observation);',
      'writeArtifact(FLOW_MISMATCH, observation);'
    );
    expect(inspect(countsFile, changed).writes(countsId)).toEqual([mismatchArtifact]);
  });

  it('FIX-RH-04 rejects swapped writers, even with both correct literals in the file', () => {
    const swapped = counts
      .replaceAll('recordObservation(FLOW_COUNTS,', 'recordObservation(TEMP,')
      .replaceAll('recordObservation(FLOW_MISMATCH,', 'recordObservation(FLOW_COUNTS,')
      .replaceAll('recordObservation(TEMP,', 'recordObservation(FLOW_MISMATCH,');
    const producer = inspect(countsFile, swapped);
    expect(producer.writes(countsId)).toEqual([mismatchArtifact]);
    expect(producer.writes(mismatchId)).toEqual([
      join(REGISTERED_EVIDENCE_ROOT, `${countsId}.json`),
    ]);
  });

  it('FIX-RH-04 rejects an unresolved downstream writer argument', () => {
    const changed = mutate(
      counts,
      'writeArtifact(flow, observation);',
      'writeArtifact(unknownFlow(), observation);'
    );
    expect(inspect(countsFile, changed).writes(countsId)).toEqual(['<unresolved write>']);
  });

  it('FIX-RH-04 resolves direct joins and helper paths with a test options argument', () => {
    const direct = `
const FLOW = 'FLOW-direct';
const ROOT = resolve(import.meta.dirname, '../../../../..');
const ARTIFACT = join('.tmp', 'direct', \`\${FLOW}.json\`);
function writeArtifact(row) {
  const path = join(ROOT, ARTIFACT);
  writeFileSync(path, JSON.stringify(row));
}
it(FLOW, {timeout: 2000}, () => { writeArtifact({flow: FLOW}); });
`;
    expect(inspect(countsFile, direct).writes('FLOW-direct')).toEqual([
      '.tmp/direct/FLOW-direct.json',
    ]);
    const throughHelper = `
const FLOW = 'FLOW-helper';
const ROOT = resolve(import.meta.dirname, '../../../../..');
function flowArtifact(flow) { return join(ROOT, '.tmp', \`\${flow}.json\`); }
function writeFlowArtifact(flow, row) {
  const path = flowArtifact(flow);
  writeFileSync(path, JSON.stringify(row));
}
it(FLOW, () => { writeFlowArtifact(FLOW, {}); });
`;
    expect(inspect(countsFile, throughHelper).writes('FLOW-helper')).toEqual([
      '.tmp/FLOW-helper.json',
    ]);
  });

  it('FIX-RH-04 rejects an ambient alias or later override at the child launch', () => {
    const fixture = `
import { spawnSync } from 'node:child_process';
const HOLO = join(import.meta.dirname, '../../../../..', 'bin/holo');
const CLI = join(import.meta.dirname, '../../../../..', 'packages/platform/src/cli/holo.ts');
function candidateCliEnv() { return { HOLO_CLI: CLI }; }
function launch(env = candidateCliEnv()) { spawnSync(HOLO, [], { env }); }
const ambient = { ...process.env };
launch(candidateCliEnv());
`;
    expect(inspect(countsFile, fixture).unpinned()).toEqual([]);
    for (const changed of [
      mutate(fixture, 'launch(candidateCliEnv());', 'launch(ambient);'),
      mutate(
        fixture,
        'launch(candidateCliEnv());',
        "launch({ ...candidateCliEnv(), HOLO_CLI: '/other' });"
      ),
      mutate(fixture, '{ env });', '{ env, ...unknownOptions });'),
      mutate(fixture, '{ env });', '{ env: { ...env, HOLO_REPO_ROOT: "/other" } });'),
      mutate(
        fixture,
        'spawnSync(HOLO, [], { env });',
        "const opts = { env: { ...env } }; opts.env.HOLO_CLI = '/other'; spawnSync(HOLO, [], opts);"
      ),
      mutate(
        fixture,
        'spawnSync(HOLO, [], { env });',
        "const alias = env; alias.HOLO_CLI = '/other'; spawnSync(HOLO, [], { env });"
      ),
      mutate(fixture, '[], { env }', '[]'),
      mutate(fixture, 'return { HOLO_CLI: CLI }', 'return ambient'),
      mutate(fixture, 'return { HOLO_CLI: CLI }', "return { HOLO_CLI: '/other' }"),
    ])
      expect(inspect(countsFile, changed).unpinned()).not.toEqual([]);
  });

  const launchFixture = `
import * as cp from 'node:child_process';
import { execFile as execute, spawnSync } from 'node:child_process';
import { promisify as asyncVersion } from 'node:util';
const HOLO = join(import.meta.dirname, '../../../../..', 'bin/holo');
const CLI = join(import.meta.dirname, '../../../../..', 'packages/platform/src/cli/holo.ts');
const { execFile: run } = cp;
const alias = run;
const promised = asyncVersion(alias);
const env = { HOLO_CLI: CLI };
spawnSync(HOLO, [], { env });
`;

  it('FIX-RH-04 checks each child-process binding, including an extra aliased launch', () => {
    for (const name of ['cp.execFile', 'execute', 'run', 'alias', 'promised']) {
      const accepted = `${launchFixture}\n${name}(HOLO, [], { env });`;
      expect(inspect(countsFile, accepted).unpinned(), name).toEqual([]);
      const unpinned = `${launchFixture}\n${name}(HOLO, [], { env: process.env });`;
      expect(inspect(countsFile, unpinned).unpinned(), name).toHaveLength(1);
    }
  });

  it('FIX-RH-04 rejects an environment handed to an unknown mutator before launch', () => {
    const beforeLaunch = 'spawnSync(HOLO, [], { env });';
    for (const mutation of [
      'unresolvedHelper(42, env);',
      'const aliasEnv = env; unresolvedHelper(aliasEnv);',
      'delete env.HOLO_CLI;',
      'env.HOLO_CLI += "/other";',
      'env.PGSERVICE++;',
      'Object.assign(env, process.env);',
    ]) {
      const changed = mutate(launchFixture, beforeLaunch, `${mutation}\n${beforeLaunch}`);
      expect(inspect(countsFile, changed).unpinned(), mutation).not.toEqual([]);
    }
  });

  it('FIX-RH-04 checks the fixture harness launch as well as its caller', () => {
    expect(inspect(join(REPO_ROOT, FIXTURE_WORLD)).unpinned()).toEqual([]);
    expect(readFileSync(CANDIDATE_CLI, 'utf8').length).toBeGreaterThan(0);
  });
});

// The runner selects this check only after the sibling repairs land.
describe('registered flow producers across the outcome', () => {
  it('maps all six registered selectors to distinct artifacts and pinned launches', () => {
    expect(manifest.flows).toHaveLength(6);
    expect(new Set(manifest.flows.map((flow) => flow.artifact)).size).toBe(6);
    for (const flow of manifest.flows) check(flow);
    expect(inspect(join(REPO_ROOT, FIXTURE_WORLD)).unpinned()).toEqual([]);
  });
});
