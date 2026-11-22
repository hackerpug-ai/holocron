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

function lineOf(node: ts.Node): number {
  return node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
}

/** A literal member name: `execFile`, `'execFile'` or `` `execFile` `` — never `${name}`. */
function memberName(node: ts.Expression | undefined): string | undefined {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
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
  // A let/var alias is not provable: its initializer can be replaced before the
  // call, so it carries the `?mutable` sentinel and the caller must refuse it.
  function importedMember(expr: ts.Expression | undefined, depth = 0): string | undefined {
    if (!expr || depth > 24) return undefined;
    if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr))
      return importedMember(expr.expression, depth + 1);
    if (ts.isNonNullExpression(expr)) return importedMember(expr.expression, depth + 1);
    if (ts.isPropertyAccessExpression(expr)) {
      const owner = importedMember(expr.expression, depth + 1);
      return owner && `${owner}.${expr.name.text}`;
    }
    if (ts.isElementAccessExpression(expr)) {
      const owner = importedMember(expr.expression, depth + 1);
      if (!owner) return undefined;
      // `cp['execFile']` and `cp[`spawn`]` name one member; `cp[name]` does not.
      const member = memberName(expr.argumentExpression);
      return `${owner}.${member ?? '*'}`;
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
    if (ts.isVariableDeclaration(decl)) {
      const list = decl.parent;
      const immutable =
        ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;
      const base = importedMember(decl.initializer, depth + 1);
      return base && (immutable ? base : `${base}?mutable`);
    }
    if (ts.isBindingElement(decl) && ts.isObjectBindingPattern(decl.parent)) {
      const owner = decl.parent.parent;
      const prop = decl.propertyName ?? decl.name;
      if (ts.isVariableDeclaration(owner) && (ts.isIdentifier(prop) || ts.isStringLiteral(prop))) {
        const list = owner.parent;
        const immutable =
          ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;
        const module = importedMember(owner.initializer, depth + 1);
        return module && `${module}.${prop.text}${immutable ? '' : '?mutable'}`;
      }
    }
    return undefined;
  }
  const CP = 'node:child_process';
  const LAUNCH_MEMBERS = new Set([
    'spawn',
    'spawnSync',
    'execFile',
    'execFileSync',
    'exec',
    'execSync',
    'fork',
  ]);
  /** A proven launcher: a literal child-process member, never `.*` or a mutable alias. */
  function launcher(member: string | undefined): boolean {
    if (!member?.startsWith(`${CP}.`)) return false;
    return LAUNCH_MEMBERS.has(member.slice(CP.length + 1));
  }
  const launches = new Set(allCalls.filter((call) => launcher(importedMember(call.expression))));

  /** A child-process use the analysis cannot resolve to one literal launcher. */
  type Finding = {
    readonly kind: 'alias' | 'escape' | 'invocation' | 'member';
    readonly line: number;
    readonly use: string;
  };

  /** A position that binds a name rather than using a value. */
  function namePosition(id: ts.Identifier): boolean {
    const parent = id.parent;
    if (!parent) return false;
    if (ts.isPropertyAccessExpression(parent) && parent.name === id) return true;
    if (ts.isPropertyAssignment(parent) && parent.name === id) return true;
    if (ts.isBindingElement(parent) && parent.propertyName === id) return true;
    if (ts.isBindingElement(parent) && parent.name === id) return true;
    if (ts.isVariableDeclaration(parent) && parent.name === id) return true;
    if (ts.isParameter(parent) && parent.name === id) return true;
    if (
      ts.isImportSpecifier(parent) ||
      ts.isImportClause(parent) ||
      ts.isNamespaceImport(parent) ||
      ts.isImportEqualsDeclaration(parent)
    )
      return true;
    return false;
  }

  /**
   * The outermost expression one child-process binding is consumed by.
   *
   * Only wrappers that keep the same value are climbed — parentheses, a type
   * assertion, a member access and an invocation of it. An argument, a stored
   * value, a returned value or a spread is the outermost use itself, so an
   * escape is never mistaken for the value it escaped from.
   */
  function outermostUse(start: ts.Expression): ts.Node {
    let current: ts.Node = start;
    for (;;) {
      const parent = current.parent;
      if (!parent) return current;
      if (
        (ts.isParenthesizedExpression(parent) ||
          ts.isAsExpression(parent) ||
          ts.isNonNullExpression(parent)) &&
        parent.expression === current
      ) {
        current = parent;
        continue;
      }
      if (
        (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) &&
        parent.expression === current
      ) {
        current = parent;
        continue;
      }
      if (ts.isCallExpression(parent) && parent.expression === current) {
        current = parent;
        continue;
      }
      return current;
    }
  }

  /** A declaration initializer binds the value under a name; its uses are visited on their own. */
  function bindingPosition(node: ts.Node): boolean {
    const parent = node.parent;
    if (!parent) return false;
    if (ts.isVariableDeclaration(parent) && parent.initializer === node) return true;
    if (ts.isParameter(parent) && parent.initializer === node) return true;
    return false;
  }

  function leafOf(member: string | undefined): string {
    const plain = (member ?? '').replace('?mutable', '');
    return plain.startsWith(CP) ? plain.slice(CP.length + 1) : '';
  }

  /**
   * Classify the ONE use this binding has.
   *
   * A resolved launcher invocation is the only accepted call. An indirect
   * invocation through `.call`/`.apply`/`.bind`, a computed or unknown member, an
   * argument to any callee but `promisify`, and a value stored or returned are all
   * findings: unknown is never "not a launcher".
   */
  function classify(identifier: ts.Identifier): Finding | undefined {
    const use = outermostUse(identifier);
    const line = lineOf(identifier);
    const expression = ts.isCallExpression(use) ? use.expression : use;
    const member = importedMember(expression);
    if (member?.includes('?mutable') === true) {
      return { kind: 'alias', line, use: 'a mutable child-process alias' };
    }
    const leaf = leafOf(member);
    // A computed member names no member at all, wherever its value goes — including
    // a binding whose own use never comes.
    if (leaf === '*') return { kind: 'member', line, use: 'a computed member' };
    if (bindingPosition(use)) return undefined;
    if (ts.isCallExpression(use)) {
      if (LAUNCH_MEMBERS.has(leaf)) return undefined;
      const indirect = /^(.+)\.(?:call|apply|bind)$/.exec(leaf);
      if (indirect?.[1] !== undefined && LAUNCH_MEMBERS.has(indirect[1])) {
        return { kind: 'invocation', line, use: `${leaf}(...)` };
      }
      return { kind: 'member', line, use: leaf === '' ? 'the namespace itself' : leaf };
    }
    // Not an invocation: the value is handed somewhere.
    const parent = use.parent;
    if (
      parent !== undefined &&
      ts.isCallExpression(parent) &&
      parent.arguments.includes(use as ts.Expression) &&
      importedMember(parent.expression) === 'node:util.promisify' &&
      LAUNCH_MEMBERS.has(leaf)
    )
      return undefined;
    if (!LAUNCH_MEMBERS.has(leaf)) {
      return { kind: 'member', line, use: leaf === '' ? 'the namespace' : leaf };
    }
    const handedTo =
      parent !== undefined && ts.isCallExpression(parent) ? parent.expression.getText() : undefined;
    return {
      kind: 'escape',
      line,
      use: handedTo === undefined ? use.getText().slice(0, 40) : `${handedTo}(...) argument`,
    };
  }

  /** A `let`/`var` binding of a launcher can be replaced before its use. */
  function mutableBindings(): Finding[] {
    const found: Finding[] = [];
    for (const unit of files.values()) {
      for (const decl of nodes(unit, ts.isVariableDeclaration)) {
        const list = decl.parent;
        const immutable =
          ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;
        if (immutable) continue;
        if (!importedMember(decl.initializer)?.startsWith(CP)) continue;
        found.push({ kind: 'alias', line: lineOf(decl), use: 'a mutable child-process alias' });
      }
    }
    return found;
  }

  /**
   * Every child-process use that cannot be resolved to one literal launcher.
   *
   * The outermost use of every imported namespace, launcher, alias and
   * destructured member is classified, so one recognized launch beside an
   * escape, an indirect invocation or a computed member can never hide it.
   */
  function childProcessProblems(): Finding[] {
    const found = new Map<string, Finding>();
    for (const unit of files.values()) {
      for (const identifier of nodes(unit, ts.isIdentifier)) {
        if (namePosition(identifier)) continue;
        const member = importedMember(identifier);
        if (!member?.startsWith(CP)) continue;
        const finding = classify(identifier);
        if (finding) found.set(`${finding.kind}:${finding.line}:${finding.use}`, finding);
      }
    }
    for (const finding of mutableBindings())
      found.set(`${finding.kind}:${finding.line}:${finding.use}`, finding);
    return [...found.values()];
  }

  // Object identity, not identifier text. A mutable or destructured alias still
  // names the same object until it is reassigned, so it is followed for mutation
  // identity; writing through a different binding is never read as an edit.
  function storedMember(
    base: ts.Expression,
    field: string,
    hops: number
  ): { root?: ts.Declaration; fields: string[] } | undefined {
    if (hops > 16) return undefined;
    if (
      ts.isParenthesizedExpression(base) ||
      ts.isAsExpression(base) ||
      ts.isNonNullExpression(base)
    )
      return storedMember(base.expression, field, hops + 1);
    let literal: ts.ObjectLiteralExpression | undefined;
    if (ts.isObjectLiteralExpression(base)) literal = base;
    else if (ts.isIdentifier(base)) {
      const decl = declaration(base);
      if (decl && ts.isVariableDeclaration(decl) && decl.initializer) {
        if (ts.isObjectLiteralExpression(decl.initializer)) literal = decl.initializer;
      }
    }
    if (!literal) return undefined;
    for (const prop of [...literal.properties].reverse()) {
      if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === field)
        return address(prop.name, hops + 1);
      if (
        ts.isPropertyAssignment(prop) &&
        !ts.isComputedPropertyName(prop.name) &&
        (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
        prop.name.text === field
      )
        return address(prop.initializer, hops + 1);
    }
    return undefined;
  }

  function address(node: ts.Expression, hops = 0): { root?: ts.Declaration; fields: string[] } {
    if (hops > 16) return { fields: [] };
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isNonNullExpression(node)
    )
      return address(node.expression, hops + 1);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const field = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : ts.isStringLiteralLike(node.argumentExpression)
          ? node.argumentExpression.text
          : '*';
      // `holder.env` is the tracked object itself when `holder` stores it under
      // that literal key; an unresolvable stored value keeps the old path shape.
      const stored = storedMember(node.expression, field, hops);
      if (stored?.root) return stored;
      const owner = address(node.expression, hops + 1);
      return { root: owner.root, fields: [...owner.fields, field] };
    }
    if (!ts.isIdentifier(node)) return { fields: [] };
    const decl = declaration(node);
    if (!decl) return { fields: [] };
    if (ts.isVariableDeclaration(decl) && decl.initializer) {
      const init = decl.initializer;
      if (
        ts.isIdentifier(init) ||
        ts.isPropertyAccessExpression(init) ||
        ts.isElementAccessExpression(init)
      )
        return address(init, hops + 1);
      return { root: decl, fields: [] };
    }
    if (ts.isBindingElement(decl) && ts.isObjectBindingPattern(decl.parent)) {
      const owner = decl.parent.parent;
      const prop = decl.propertyName ?? decl.name;
      if (
        ts.isVariableDeclaration(owner) &&
        owner.initializer &&
        (ts.isIdentifier(prop) || ts.isStringLiteral(prop))
      ) {
        const stored = storedMember(owner.initializer, prop.text, hops);
        if (stored?.root) return stored;
        const base = address(owner.initializer, hops + 1);
        if (base.root) return { root: base.root, fields: [...base.fields, prop.text] };
      }
    }
    return { root: decl, fields: [] };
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

  /**
   * True when this expression hands over the WHOLE tracked object — or a holder
   * that contains it — rather than one of its properties.
   *
   * A property read is a copy the callee cannot write through, so it never counts.
   * A whole holder (`{ env }`, `[env]`, `holder` where `holder = { env }`) does,
   * and that is exactly the aggregate escape an unknown callee can mutate.
   */
  function carries(node: ts.Expression | undefined, root: ts.Declaration, depth = 0): boolean {
    if (!node || depth > 12) return false;
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isNonNullExpression(node)
    )
      return carries(node.expression, root, depth + 1);
    if (ts.isObjectLiteralExpression(node))
      return node.properties.some((prop) => {
        if (ts.isSpreadAssignment(prop)) return carries(prop.expression, root, depth + 1);
        if (ts.isPropertyAssignment(prop)) return carries(prop.initializer, root, depth + 1);
        if (ts.isShorthandPropertyAssignment(prop)) return carries(prop.name, root, depth + 1);
        return false;
      });
    if (ts.isArrayLiteralExpression(node))
      return node.elements.some((element) => carries(element, root, depth + 1));
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const whole = address(node);
      return whole.root === root && whole.fields.length === 0;
    }
    if (!ts.isIdentifier(node)) return false;
    const whole = address(node);
    if (whole.root === root && whole.fields.length === 0) return true;
    const decl = declaration(node);
    if (decl && ts.isVariableDeclaration(decl) && decl.initializer)
      return carries(decl.initializer, root, depth + 1);
    return false;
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
    depth: number,
    until: ts.Node = call
  ) {
    const next = new Map(frame);
    fn.parameters.forEach((param, index) => {
      next.set(param, (keys) => {
        const arg = call.arguments[index];
        return arg && arg.getText() !== 'undefined'
          ? value(arg, keys, frame, depth + 1, arg, until)
          : value(param.initializer, keys, next, depth + 1, param.initializer, until);
      });
    });
    return next;
  }

  function value(
    expr: ts.Expression | undefined,
    keys: string[] = [],
    frame: Frame = empty,
    depth = 0,
    use: ts.Node | undefined = expr,
    until: ts.Node | undefined = use
  ): Value {
    if (!expr || depth > 48) return UNKNOWN;
    const sub = (n: ts.Expression | undefined, k = keys, at = use) =>
      value(n, k, frame, depth + 1, at, until);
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
      // A spread copies the source AT THIS POINT: a write to the source object
      // after the copy is not in the copy, so the copy's own limit is the spread.
      const atCopy = (n: ts.Expression, k: string[], snapshot: ts.Node) =>
        value(n, k, frame, depth + 1, snapshot, snapshot);
      for (const property of [...expr.properties].reverse()) {
        if (ts.isSpreadAssignment(property)) {
          // Resolve the top-level property first: an existing object with a missing
          // nested property still shadows an earlier object of the same name.
          const result = atCopy(property.expression, keys, property);
          if (result !== ABSENT) return result;
          if (rest.length && atCopy(property.expression, [key], property) !== ABSENT) return ABSENT;
        } else if (!property.name || ts.isComputedPropertyName(property.name)) return UNKNOWN;
        else if (
          (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
          property.name.text === key
        ) {
          if (ts.isPropertyAssignment(property)) return sub(property.initializer, rest);
          if (ts.isShorthandPropertyAssignment(property)) return sub(property.name, rest);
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
    // Follow simple aliases by identity. Mutating an alias after object
    // construction changes the same object the child receives, so every use up
    // to the launch (not merely up to the options literal) is considered.
    const origin = address(expr);
    const limit =
      until && until.getSourceFile() === expr.getSourceFile() ? until.end : (use ?? expr).end;
    const conditional = (op: ts.Node) =>
      ts.findAncestor(op, (scope) =>
        ts.isFunctionLike(scope)
          ? 'quit'
          : ts.isIfStatement(scope) || ts.isIterationStatement(scope, false)
      ) !== undefined;
    for (const op of mutations) {
      if (op.getSourceFile() !== expr.getSourceFile() || op.pos <= decl.pos || op.pos >= limit)
        continue;
      if (ts.isCallExpression(op)) {
        if (!keys.length || !origin.root) continue;
        for (const [index, arg] of op.arguments.entries()) {
          // The whole environment, or a holder that carries it, reaches this
          // callee. A property read does not: a string copy cannot be mutated.
          if (!carries(arg, origin.root)) continue;
          if (index === 0 && sweepsArgument(op)) {
            if (keys[0]?.startsWith('PG'))
              current = conditional(op) ? agree([current, ABSENT]) : ABSENT;
          } else if (!readOnlyCall(op, index)) return UNKNOWN;
        }
        continue;
      }
      // Handing the environment to a different binding — `alias = env` or
      // `holder.env = env` — creates a second handle on the same object, so a
      // write through it would be invisible here. Refuse that proof. This only
      // applies while a property of the tracked object is being read: storing a
      // *value* into the environment is not an escape of that value.
      if (
        keys.length > 0 &&
        ts.isBinaryExpression(op) &&
        op.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        origin.root !== undefined &&
        address(op.left).root !== origin.root &&
        carries(op.right, origin.root)
      )
        return UNKNOWN;
      const lhs = ts.isDeleteExpression(op) ? op.expression : isUpdate(op) ? op.operand : op.left;
      const changed = address(lhs);
      if (!origin.root || changed.root !== origin.root) continue;
      // A plain `alias = value` rebinds that alias; it changes the tracked
      // value only when the written binding is the one being resolved. Writing
      // through a different binding never edits the object it borrowed.
      if (
        ts.isBinaryExpression(op) &&
        op.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(lhs) &&
        declaration(lhs) !== decl
      )
        continue;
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

  /**
   * The inherited libpq sweep, proven rather than assumed.
   *
   * Listing settings is not enough: a builder that deletes exactly the listed
   * names and nothing else still inherits a tenth one. The sentinel below matches
   * the sweep's own `^PG[A-Z]` test and no producer can spell it, so resolving it
   * ABSENT proves a sweep over every inherited libpq name ran. A builder that
   * spreads `process.env` without such a sweep leaves it UNKNOWN and is refused.
   */
  const PG_SWEEP_SENTINEL = 'PGX_FIX_RH_04_SWEEP_MUST_BE_PRESENT';

  function pinned(expr: ts.Expression | undefined, prefix: string[] = [], until?: ts.Node) {
    const absent = (key: string) => value(expr, [...prefix, key], empty, 0, expr, until) === ABSENT;
    return (
      value(expr, [...prefix, 'HOLO_CLI'], empty, 0, expr, until) === CANDIDATE_CLI &&
      ['HOLO_PRIMARY_ROOT', 'HOLO_REPO_ROOT', 'HOLO_MIGRATIONS_DIR'].every(absent) &&
      absent(PG_SWEEP_SENTINEL)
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
    const problems: string[] = childProcessProblems().map(
      (finding) => `${finding.kind} at line ${finding.line}: ${finding.use}`
    );
    if (!cliCalls.length) problems.push('no candidate CLI launch');
    for (const call of cliCalls) {
      const exe = value(call.arguments[0]);
      if (
        (exe !== join(REPO_ROOT, 'bin/holo') && exe !== CANDIDATE_CLI) ||
        !pinned(call.arguments[2], ['env'], call)
      )
        problems.push(`unresolved executable or environment at line ${lineOf(call)}`);
    }
    for (const call of calls.filter((c) => c.expression.getText() === 'buildFixtureWorld')) {
      if (!pinned(call.arguments[1], ['env'], call))
        problems.push(`fixture world without pinned env at line ${lineOf(call)}`);
    }
    return problems;
  }
  return { writes, unpinned, problems: childProcessProblems };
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

  /** The 1-based line of the first line containing `marker`. */
  function lineOfMarker(source: string, marker: string): number {
    const index = source.split('\n').findIndex((line) => line.includes(marker));
    if (index < 0) throw new Error(`the fixture holds no '${marker}'`);
    return index + 1;
  }

  /** The structured child-process findings for one source. */
  function findingsOf(source: string) {
    return inspect(countsFile, source).problems();
  }

  it('FIX-RH-04 resolves dot, bracket and aliased launchers beside a good launch', () => {
    // Every supported form is a resolved launch and is accepted with the pinned env.
    for (const name of [
      'cp.execFile',
      'execute',
      'run',
      'alias',
      'promised',
      "cp['execFile']",
      'cp["spawnSync"]',
      'cp[`execFile`]',
    ]) {
      const accepted = `${launchFixture}\n${name}(HOLO, [], { env });`;
      expect(findingsOf(accepted), name).toEqual([]);
      expect(inspect(countsFile, accepted).unpinned(), name).toEqual([]);
      // The same launch with an inherited environment names its own line.
      const unpinned = `${launchFixture}\n${name}(HOLO, [], { env: process.env });`;
      expect(inspect(countsFile, unpinned).unpinned(), name).toEqual([
        `unresolved executable or environment at line ${lineOfMarker(
          unpinned,
          `${name}(HOLO, [], { env: process.env })`
        )}`,
      ]);
    }
  });

  it('FIX-RH-04 names the bad child-process use beside a good launch', () => {
    const good = 'spawnSync(HOLO, [], { env });';
    const goodLine = lineOfMarker(launchFixture, good);
    // The clean fixture — a good pinned launch and every supported alias — is silent.
    expect(findingsOf(launchFixture)).toEqual([]);

    const faults = [
      {
        kind: 'escape',
        marker: 'unresolvedHelper(cp.execFile)',
        fault: 'unresolvedHelper(cp.execFile);',
      },
      {
        kind: 'invocation',
        marker: 'cp.execFile.call',
        fault: 'cp.execFile.call(null, HOLO, [], { env: process.env });',
      },
      {
        kind: 'member',
        marker: 'cp[chosen]',
        fault: "const chosen = 'execFile'; cp[chosen](HOLO, [], { env });",
      },
      {
        kind: 'member',
        marker: 'cp[member]',
        fault: "const member = 'execFile'; const borrowedMember = cp[member];",
      },
      {
        kind: 'escape',
        marker: 'unknownRegistry(spawnSync)',
        fault: 'unknownRegistry(spawnSync);',
      },
      {
        kind: 'escape',
        marker: 'const registry = { spawnSync }',
        fault: 'const registry = { spawnSync };',
      },
    ] as const;
    for (const { kind, marker, fault } of faults) {
      const changed = `${launchFixture}\n${fault}`;
      const badLine = lineOfMarker(changed, marker);
      const findings = findingsOf(changed);
      // The finding is AT the bad use, not merely "somewhere in this file".
      expect(
        findings.map((finding) => `${finding.kind}@${finding.line}`),
        marker
      ).toContain(`${kind}@${badLine}`);
      // The good launch is not what was reported, so one cannot mask the other.
      expect(
        findings.filter((finding) => finding.line === goodLine),
        marker
      ).toEqual([]);
      expect(inspect(countsFile, changed).unpinned(), marker).not.toEqual([]);
    }

    // The one understood borrow still passes with a good launch beside it.
    const borrowed = `${launchFixture}\nconst borrowedAgain = asyncVersion(execute);`;
    expect(findingsOf(borrowed)).toEqual([]);
    expect(inspect(countsFile, borrowed).unpinned()).toEqual([]);
  });

  it('FIX-RH-04 identifies the affected launch after a mutable alias escapes to a mutator', () => {
    const good = 'spawnSync(HOLO, [], { env });';
    for (const escapeCase of [
      'let mutable = env;\nunresolvedHelper(mutable);',
      'let mutable = env;\nunresolvedHelper(42, mutable);',
      'var variable = env;\nunresolvedHelper(variable);',
      'const { env: borrowedEnv } = { env };\nunresolvedHelper(borrowedEnv);',
      'const holder = { env };\nunresolvedHelper(holder.env);',
      'let reassigned = env;\nreassigned.HOLO_CLI = "/other";',
    ]) {
      const changed = mutate(launchFixture, good, `${escapeCase}\n${good}`);
      // Exactly the affected launch is named — not "no candidate CLI launch" and
      // not a finding about the good call.
      expect(inspect(countsFile, changed).unpinned(), escapeCase).toEqual([
        `unresolved executable or environment at line ${lineOfMarker(changed, good)}`,
      ]);
    }
  });

  it('FIX-RH-04 rejects an environment handed to an unknown mutator before launch', () => {
    const beforeLaunch = 'spawnSync(HOLO, [], { env });';
    for (const mutation of [
      'unresolvedHelper(42, env);',
      'const aliasEnv = env; unresolvedHelper(aliasEnv);',
      'delete env.HOLO_CLI;',
      'env.HOLO_CLI += "/other";',
      'Object.assign(env, process.env);',
    ]) {
      const changed = mutate(launchFixture, beforeLaunch, `${mutation}\n${beforeLaunch}`);
      expect(inspect(countsFile, changed).unpinned(), mutation).toEqual([
        `unresolved executable or environment at line ${lineOfMarker(changed, beforeLaunch)}`,
      ]);
    }
  });

  it('FIX-RH-04 rejects an aggregate escape and an assignment alias', () => {
    const good = 'spawnSync(HOLO, [], { env });';
    for (const escapeCase of [
      'const holder = { env };\nunresolvedHelper(holder);',
      'const holder = [env];\nunresolvedHelper(holder);',
      'let assignedAlias;\nassignedAlias = env;\nassignedAlias.HOLO_CLI = "/other";',
    ]) {
      const changed = mutate(launchFixture, good, `${escapeCase}\n${good}`);
      const label = escapeCase.split('\n')[0] ?? escapeCase;
      expect(inspect(countsFile, changed).unpinned(), label).toEqual([
        `unresolved executable or environment at line ${lineOfMarker(changed, good)}`,
      ]);
    }
  });

  it('FIX-RH-04 resolves a spread copy at the moment it is taken', () => {
    const copyFixture = (body: string) => `
import { spawnSync } from 'node:child_process';
const HOLO = join(import.meta.dirname, '../../../../..', 'bin/holo');
const CLI = join(import.meta.dirname, '../../../../..', 'packages/platform/src/cli/holo.ts');
function candidateCliEnv() {
  const env = { ...process.env };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  delete env.HOLO_MIGRATIONS_DIR;
  ${body}
  return env;
}
function launch(env = candidateCliEnv()) { spawnSync(HOLO, [], { env }); }
launch();
`;
    const sweep =
      'for (const name of Object.keys(env)) { if (/^PG[A-Z]/.test(name)) delete env[name]; }';
    const launchLine = (source: string) => lineOfMarker(source, 'spawnSync(HOLO, [], { env });');

    // Copied AFTER the sweep and the pin: the copy is the pinned environment.
    const early = copyFixture(`${sweep}\n  env.HOLO_CLI = CLI;`);
    expect(inspect(countsFile, early).unpinned()).toEqual([]);

    // Copied BEFORE both: the copy still carries every inherited setting, so a
    // later sweep of the source must not be read into an earlier snapshot.
    const late = copyFixture(
      `const copy = { ...env };\n  ${sweep}\n  env.HOLO_CLI = CLI;\n  return copy;`
    );
    expect(inspect(countsFile, late).unpinned()).toEqual([
      `unresolved executable or environment at line ${launchLine(late)}`,
    ]);
  });

  it('FIX-RH-04 proves the inherited libpq sweep rather than a key list', () => {
    const builder = (body: string) => `
import { spawnSync } from 'node:child_process';
const HOLO = join(import.meta.dirname, '../../../../..', 'bin/holo');
const CLI = join(import.meta.dirname, '../../../../..', 'packages/platform/src/cli/holo.ts');
function candidateCliEnv(overrides = {}) {
  const env = { ...process.env, ...overrides };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  delete env.HOLO_MIGRATIONS_DIR;
  ${body}
  env.HOLO_CLI = CLI;
  return env;
}
function launch(env = candidateCliEnv()) { spawnSync(HOLO, [], { env }); }
launch();
`;
    const sweep =
      'for (const name of Object.keys(env)) { if (/^PG[A-Z]/.test(name)) delete env[name]; }';
    // The real shape: one sweep removes every inherited libpq name.
    expect(inspect(countsFile, builder(sweep)).unpinned()).toEqual([]);
    // Deleting ONE named setting leaves every other inherited one intact: the
    // proof must not accept a hand-written list that happens to name one.
    expect(
      inspect(countsFile, builder('delete env.PGSERVICE;')).unpinned(),
      'one named delete is not a sweep'
    ).not.toEqual([]);
    // Inheriting the whole environment and clearing nothing is refused.
    expect(
      inspect(countsFile, builder('')).unpinned(),
      'an inherited environment needs a sweep'
    ).not.toEqual([]);
    // An environment that inherits nothing needs no sweep at all.
    const literal = `
import { spawnSync } from 'node:child_process';
const HOLO = join(import.meta.dirname, '../../../../..', 'bin/holo');
const CLI = join(import.meta.dirname, '../../../../..', 'packages/platform/src/cli/holo.ts');
const env = { HOLO_CLI: CLI };
spawnSync(HOLO, [], { env });
`;
    expect(inspect(countsFile, literal).unpinned()).toEqual([]);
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
