/**
 * FIX-RH-04B — the flow evidence paths and the candidate CLI are structural.
 *
 * This file is infrastructure-free: it launches no service, opens no database
 * and spawns no CLI. It reads the outcome registry and the producer files from
 * disk and resolves what each producer's OWN write site computes:
 *
 * - the artifact write call and the helper that builds its path are found first;
 * - the flow value is read from the literal passed at that write call (or the
 *   constant the write site uses), never synthesized from the registry id;
 * - the resolved absolute path is compared with the registered artifact.
 *
 * CLI launches are traced the same way: the `execFile`/`spawn` call is located,
 * the environment object it receives is followed to the function that builds it,
 * and that builder must pin this checkout's `holo.ts` and clear the inherited
 * `HOLO_PRIMARY_ROOT`, `HOLO_REPO_ROOT` and `PG*` settings AFTER the spread.
 *
 * Two scopes, two literal names, both unconditional:
 *
 * - `FIX-RH-04 owned flow evidence` — the four flows this repair owns. The
 *   standalone `-t FIX-RH-04` run selects exactly these cases.
 * - `registered flow producers across the outcome` — all six registered flows
 *   and every producer wrapper. This is the cross-task check the outcome runs
 *   after the sibling repairs land; it never gates a `FIX-RH-04` task check.
 *
 * Comments are stripped before every search, so a legacy path that survives
 * only in a comment is not a match: what is resolved is the executable constant
 * and the write call that uses it.
 */
import { readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

/** The same root as a producer's own `join(REPO_ROOT, …)` computes it. */
const ABSOLUTE_EVIDENCE_ROOT = join(REPO_ROOT, REGISTERED_EVIDENCE_ROOT);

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

/**
 * Removes `//` and block comments while leaving string and template content
 * untouched. A path in a comment therefore cannot satisfy any assertion below.
 */
function stripComments(text: string): string {
  let out = '';
  let index = 0;
  let quote: "'" | '"' | '`' | null = null;
  while (index < text.length) {
    const character = text[index] as string;
    const next = text[index + 1];
    if (quote !== null) {
      out += character;
      if (character === '\\') {
        out += next ?? '';
        index += 2;
        continue;
      }
      if (character === quote) quote = null;
      index += 1;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      out += character;
      index += 1;
      continue;
    }
    if (character === '/' && next === '/') {
      while (index < text.length && text[index] !== '\n') index += 1;
      continue;
    }
    if (character === '/' && next === '*') {
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index += 1;
      index += 2;
      continue;
    }
    out += character;
    index += 1;
  }
  return out;
}

/** Splits a call's arguments on commas that are outside strings and parentheses. */
function splitArguments(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote: "'" | '"' | '`' | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] as string;
    if (quote !== null) {
      current += character;
      if (character === '\\') {
        current += text[index + 1] ?? '';
        index += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      current += character;
      continue;
    }
    if (character === '(' || character === '{' || character === '[') depth += 1;
    if (character === ')' || character === '}' || character === ']') depth -= 1;
    if (character === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

/**
 * Evaluates the small constant grammar the producer files use: string and
 * template literals, identifiers already resolved, and `join`/`resolve` calls.
 * An expression this resolver does not understand is a failure, never a guess.
 */
function evaluate(expression: string, values: ReadonlyMap<string, string>): string {
  const text = expression.replace(/\s+/g, ' ').trim();
  const single = /^'([^']*)'$/.exec(text);
  if (single) return single[1] as string;
  const double = /^"([^"]*)"$/.exec(text);
  if (double) return double[1] as string;
  const template = /^`([^`]*)`$/.exec(text);
  if (template) {
    return (template[1] as string).replace(/\$\{([^}]+)\}/g, (_match, name: string) => {
      const value = values.get(name.trim());
      if (value === undefined) throw new Error(`cannot resolve template name ${name.trim()}`);
      return value;
    });
  }
  const call = /^(join|resolve)\((.*)\)$/.exec(text);
  if (call) {
    const args = splitArguments(call[2] as string).map((argument) => evaluate(argument, values));
    return call[1] === 'join' ? join(...args) : resolve(...args);
  }
  const identifier = values.get(text);
  if (identifier !== undefined) return identifier;
  throw new Error(`cannot resolve constant expression: ${text}`);
}

type ResolvedSource = {
  /** The producer source with comments removed. */
  readonly source: string;
  /** Every resolvable `const` in declaration order. */
  readonly values: ReadonlyMap<string, string>;
};

/** Resolves every top-level `const` this file can evaluate, in source order. */
function resolveConstants(file: string): ResolvedSource {
  const source = stripComments(readFileSync(file, 'utf8'));
  const values = new Map<string, string>();
  values.set('HERE', dirname(file));
  const declaration = /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*([^;]+);/g;
  for (let match = declaration.exec(source); match !== null; match = declaration.exec(source)) {
    const name = match[1] as string;
    const expression = match[2] as string;
    try {
      values.set(name, evaluate(expression, values));
    } catch {
      // A constant this resolver does not model (an object, a function call it
      // does not know) is simply not resolved: no assertion reads it.
    }
  }
  return { source, values };
}

function required(values: ReadonlyMap<string, string>, name: string, file: string): string {
  const value = values.get(name);
  if (value === undefined) throw new Error(`${file} declares no resolvable const ${name}`);
  return value;
}

/** One function declaration's name, parameters and body (comments already gone). */
type FunctionShape = {
  readonly name: string;
  readonly params: readonly string[];
  /** Everything from `function` to the body brace, including default values. */
  readonly signature: string;
  readonly body: string;
  /** Absolute offset of the body's opening brace. */
  readonly bodyStart: number;
};

/** The index of the `)` matching the `(` at `openIndex`, skipping strings. */
function matchingParen(text: string, openIndex: number): number {
  let depth = 0;
  let quote: "'" | '"' | '`' | null = null;
  for (let index = openIndex; index < text.length; index += 1) {
    const character = text[index] as string;
    if (quote !== null) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '(') depth += 1;
    if (character === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  throw new Error('an unbalanced parameter list was found');
}

/** The index of the `}` matching the `{` at `openIndex`, skipping strings. */
function matchingBrace(text: string, openIndex: number): number {
  let depth = 0;
  let quote: "'" | '"' | '`' | null = null;
  for (let index = openIndex; index < text.length; index += 1) {
    const character = text[index] as string;
    if (quote !== null) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '{') depth += 1;
    if (character === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  throw new Error('an unbalanced function body was found');
}

/**
 * Every top-level `function name(...) { ... }` declaration.
 *
 * A return type such as `Promise<{ … }>` opens and closes a brace pair before
 * the body; the body is the first depth-0 brace whose matching close is not
 * followed by a type operator (`>`, `|`, `&`, `,`, `.`). One-line bodies and
 * multi-line bodies are both handled by the same rule.
 */
function functionBodies(source: string): FunctionShape[] {
  const found: FunctionShape[] = [];
  const declaration = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
  for (let match = declaration.exec(source); match !== null; match = declaration.exec(source)) {
    const name = match[1] as string;
    const openParen = declaration.lastIndex - 1;
    const closeParen = matchingParen(source, openParen);
    const params = splitArguments(source.slice(openParen + 1, closeParen))
      .map((param) => param.replace(/[:?].*$/s, '').trim())
      .filter((param) => param !== '');
    let bodyStart = -1;
    let bodyEnd = -1;
    let index = closeParen + 1;
    while (index < source.length) {
      const character = source[index] as string;
      if (character === '{') {
        const close = matchingBrace(source, index);
        const after = /^\s*(.)/s.exec(source.slice(close + 1))?.[1] ?? '';
        if (!/[>|&,.]/.test(after)) {
          bodyStart = index;
          bodyEnd = close;
          break;
        }
        index = close + 1;
        continue;
      }
      if (character === ';') break;
      index += 1;
    }
    if (bodyStart < 0 || bodyEnd < 0) continue;
    found.push({
      name,
      params,
      signature: source.slice(match.index, bodyStart),
      body: source.slice(bodyStart + 1, bodyEnd),
      bodyStart,
    });
    declaration.lastIndex = bodyEnd + 1;
  }
  return found;
}

/** The function whose body contains an absolute offset, if any. */
function enclosingFunction(
  functions: readonly FunctionShape[],
  offset: number
): FunctionShape | undefined {
  return functions.find((candidate) => {
    const end = candidate.bodyStart + candidate.body.length + 1;
    return offset > candidate.bodyStart && offset <= end;
  });
}

/** One call `name(...)`, its argument text and its absolute offset. */
type CallShape = { readonly args: readonly string[]; readonly start: number };

/** Every call to `name` in `text` (declarations excluded), with balanced arguments. */
function findCalls(text: string, name: string): CallShape[] {
  const calls: CallShape[] = [];
  const pattern = new RegExp(`\\b${name}\\s*\\(`, 'g');
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const start = match.index;
    const before = text.slice(Math.max(0, start - 24), start);
    if (/function\s+$/.test(before)) continue;
    const openIndex = pattern.lastIndex - 1;
    let depth = 0;
    let quote: "'" | '"' | '`' | null = null;
    let closeIndex = -1;
    for (let index = openIndex; index < text.length; index += 1) {
      const character = text[index] as string;
      if (quote !== null) {
        if (character === '\\') index += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === "'" || character === '"' || character === '`') {
        quote = character;
        continue;
      }
      if (character === '(') depth += 1;
      if (character === ')') {
        depth -= 1;
        if (depth === 0) {
          closeIndex = index;
          break;
        }
      }
    }
    if (closeIndex < 0) throw new Error(`an unbalanced call to ${name} was found`);
    calls.push({
      args: splitArguments(text.slice(openIndex + 1, closeIndex)),
      start,
    });
    pattern.lastIndex = closeIndex + 1;
  }
  return calls;
}

/**
 * The flow literals bound at the call sites of the function that ultimately
 * writes the artifact. Follows one hop through a wrapper (e.g. `recordObservation`
 * → `writeArtifact`) and object arguments (`{ flow: FLOW_ID }`).
 */
function resolveFlowValues(
  flowExpression: string,
  writerName: string,
  functions: readonly FunctionShape[],
  values: ReadonlyMap<string, string>,
  source: string,
  depth = 0
): string[] {
  if (depth > 4) return [];
  const trimmed = flowExpression.trim();
  const direct = values.get(trimmed);
  if (direct?.startsWith('FLOW-')) return [direct];

  const property = /^([A-Za-z_$][\w$]*)\.flow$/.exec(trimmed);
  const objectParam = property?.[1] ?? trimmed;
  const writer = functions.find((candidate) => candidate.name === writerName);
  if (writer === undefined || !writer.params.includes(objectParam)) return [];

  const flows: string[] = [];
  for (const call of findCalls(source, writer.name)) {
    const first = call.args[0]?.trim() ?? '';
    if (first.startsWith('{')) {
      const propertyExpression = /(?:^|[,{])\s*flow\s*:\s*([^,}]+)/.exec(first)?.[1]?.trim();
      if (propertyExpression !== undefined) {
        const value = values.get(propertyExpression);
        if (value?.startsWith('FLOW-')) flows.push(value);
      }
      continue;
    }
    const value = values.get(first);
    if (value?.startsWith('FLOW-')) {
      flows.push(value);
      continue;
    }
    const enclosing = enclosingFunction(functions, call.start);
    if (enclosing?.params.includes(first)) {
      flows.push(...resolveFlowValues(first, enclosing.name, functions, values, source, depth + 1));
    }
  }
  return [...new Set(flows)];
}

/** The path expression inside `writeFileSync(...)`, or undefined for another write. */
function writePathExpression(body: string): string | undefined {
  const call = findCalls(body, 'writeFileSync')[0];
  return call?.args[0]?.trim();
}

/** The single `return …;` expression of a path builder. */
function builderReturn(body: string): string | undefined {
  return /return\s+([^;]+);/.exec(body)?.[1]?.trim();
}

/** A local alias `const path = <expression>;` inside the writer body. */
function localAlias(body: string, name: string): string | undefined {
  const pattern = new RegExp(`\\bconst\\s+${name}\\s*=\\s*([^;]+);`);
  return pattern.exec(body)?.[1]?.trim();
}

/**
 * Resolves the artifact paths a producer actually writes.
 *
 * Two write shapes exist in the tree and both are handled at the write itself:
 * a direct `writeFileSync(evidenceArtifact(FLOW_ID), …)`, and a writer function
 * whose local path comes from a builder and whose flow comes from its callers.
 */
function artifactPaths(file: string): { source: string; paths: string[] } {
  const { source, values } = resolveConstants(file);
  const functions = functionBodies(source);
  const paths: string[] = [];

  // Shape 1: the builder call is the path argument itself.
  const direct =
    /\bwriteFileSync\(\s*(evidenceArtifact|flowArtifact)\(\s*([A-Za-z_$][\w$.]*)\s*\)\s*,/g;
  for (let match = direct.exec(source); match !== null; match = direct.exec(source)) {
    const builderName = match[1] as string;
    const flowExpression = match[2] as string;
    const builder = functions.find((candidate) => candidate.name === builderName);
    if (builder === undefined) continue;
    const returnExpression = builderReturn(builder.body);
    if (returnExpression === undefined) continue;
    for (const flow of resolveFlowValues(flowExpression, builderName, functions, values, source)) {
      paths.push(
        evaluate(returnExpression, new Map([...values, [builder.params[0] ?? 'flow', flow]]))
      );
    }
  }

  // Shape 2: a writer function computes a local path and writes it.
  for (const writer of functions) {
    const pathExpression = writePathExpression(writer.body);
    if (pathExpression === undefined) continue;
    const aliased = localAlias(writer.body, pathExpression) ?? pathExpression;
    const builderCall = /^(evidenceArtifact|flowArtifact)\(\s*([A-Za-z_$][\w$.]*)\s*\)$/.exec(
      aliased
    );
    if (builderCall) {
      const builder = functions.find((candidate) => candidate.name === builderCall[1]);
      if (builder === undefined) continue;
      const returnExpression = builderReturn(builder.body);
      if (returnExpression === undefined) continue;
      for (const flow of resolveFlowValues(
        builderCall[2] as string,
        writer.name,
        functions,
        values,
        source
      )) {
        paths.push(
          evaluate(returnExpression, new Map([...values, [builder.params[0] ?? 'flow', flow]]))
        );
      }
      continue;
    }
    try {
      const resolved = evaluate(aliased, values);
      if (resolved.endsWith('.json')) paths.push(resolved);
    } catch {
      // Not a path expression this resolver models; the builder assertions above
      // are what fail closed for the shapes the producers use.
    }
  }

  return { source, paths: [...new Set(paths)] };
}

/** The flow a resolved artifact path names: its basename without `.json`. */
function flowOf(path: string): string {
  return basename(path, '.json');
}

/**
 * True when `text` pins the candidate CLI in `builderName`: the assignment is
 * after the inherited spread, the assigned constant resolves to this checkout's
 * `holo.ts`, and the alternate roots and libpq targets are removed.
 */
function pinsCandidateCli(
  source: string,
  values: ReadonlyMap<string, string>,
  builderName: string
) {
  const functions = functionBodies(source);
  const builder = functions.find((candidate) => candidate.name === builderName);
  if (builder === undefined) return false;
  const spread = builder.body.indexOf('...process.env');
  const assignment = /env\.HOLO_CLI\s*=\s*([A-Za-z_$][\w$]*)\s*;/.exec(builder.body);
  const envAt = /env\.HOLO_CLI\s*=/.exec(builder.body);
  if (spread < 0 || assignment === null || envAt === null || (envAt.index ?? 0) < spread) {
    return false;
  }
  const assigned = values.get(assignment[1] as string);
  if (assigned !== CANDIDATE_CLI) return false;
  const functionsNow = functionBodies(source);
  const helperCall = /([A-Za-z_$][\w$]*)\(env\)/.exec(builder.body)?.[1];
  const helperClearsPg =
    helperCall !== undefined &&
    (functionsNow.find((candidate) => candidate.name === helperCall)?.body.includes('/^PG[A-Z]/') ??
      false);
  return (
    builder.body.includes('delete env.HOLO_PRIMARY_ROOT;') &&
    builder.body.includes('delete env.HOLO_REPO_ROOT;') &&
    (builder.body.includes('/^PG[A-Z]/') || helperClearsPg)
  );
}

/**
 * Traces the CLI launch: `runHolo` must pass its `env` variable to a launch of
 * `HOLO`, and that default must be the builder the file actually pins.
 */
function cliLaunchPinned(source: string, values: ReadonlyMap<string, string>): boolean {
  const functions = functionBodies(source);
  const runner = functions.find((candidate) => candidate.name === 'runHolo');
  if (runner === undefined) return false;
  const builderName = functions.some((candidate) => candidate.name === 'candidateCliEnv')
    ? 'candidateCliEnv'
    : functions.some((candidate) => candidate.name === 'fixtureWorldChildEnv')
      ? 'fixtureWorldChildEnv'
      : '';
  if (builderName === '') return false;
  if (!pinsCandidateCli(source, values, builderName)) return false;
  const defaultPinned = /=\s*(candidateCliEnv|fixtureWorldChildEnv)\(/.test(runner.signature);
  const harnessPinned =
    builderName === 'fixtureWorldChildEnv' && source.includes('const env = fixtureWorldChildEnv(');
  if (!defaultPinned && !harnessPinned) return false;
  const envProperty = /[,{]\s*env\s*[,}]|env:\s*([A-Za-z_$][\w$]*)/.exec(runner.body);
  if (envProperty === null) return false;
  const envName = envProperty[1] ?? 'env';
  if (
    envName !== 'env' &&
    !new RegExp(`(?:let|const)\\s+${envName}\\s*=\\s*env\\b`).test(runner.body)
  ) {
    return false;
  }
  const launches = [
    ...findCalls(runner.body, 'execFileAsync'),
    ...findCalls(runner.body, 'execFile'),
    ...findCalls(runner.body, 'spawnSync'),
    ...findCalls(runner.body, 'spawn'),
  ];
  return launches.some((call) => {
    const callee = call.args[0]?.trim() ?? '';
    return /\bHOLO(_TS|_BIN)?\b/.test(callee);
  });
}

/** Every `runHolo(...)` call whose second argument is a raw `process.env`. */
function rawEnvLaunches(source: string): string[] {
  const raw: string[] = [];
  for (const call of findCalls(source, 'runHolo')) {
    const envExpression = call.args[1]?.trim() ?? '';
    if (envExpression.includes('process.env')) raw.push(envExpression);
  }
  return raw;
}

/** Every `buildFixtureWorld(...)` call whose options omit a pinned `env`. */
function unpinnedFixtureCalls(source: string): string[] {
  const unpinned: string[] = [];
  for (const call of findCalls(source, 'buildFixtureWorld')) {
    const options = call.args[1]?.trim() ?? '';
    if (!/\benv:\s*[A-Za-z_$][\w$]*\(/.test(options)) unpinned.push(options);
  }
  return unpinned;
}

/**
 * Every direct launch of the candidate CLI (`execFile`/`spawn` with `HOLO` as
 * the executable) whose options carry a raw environment or an environment the
 * file does not build from a pinned builder. The `runHolo` launch is covered by
 * `cliLaunchPinned`; a second, hand-rolled launch must not escape it.
 */
function unpinnedDirectLaunches(source: string): string[] {
  const unpinned: string[] = [];
  const launches = [
    ...findCalls(source, 'execFileAsync'),
    ...findCalls(source, 'execFile'),
    ...findCalls(source, 'spawnSync'),
    ...findCalls(source, 'spawn'),
  ];
  for (const call of launches) {
    const callee = call.args[0]?.trim() ?? '';
    if (!/\bHOLO(_TS|_BIN)?\b/.test(callee)) continue;
    const options = call.args[2]?.trim() ?? '';
    if (options.includes('process.env')) {
      unpinned.push(options);
      continue;
    }
    const envExpression = /\benv:\s*([A-Za-z_$][\w$]*)/.exec(options)?.[1];
    if (envExpression === undefined) continue;
    if (envExpression === 'env' || envExpression === 'childEnv') continue;
    const assignment = source.indexOf(`const ${envExpression} =`);
    if (assignment < 0) {
      unpinned.push(options);
      continue;
    }
    const builderText = source.slice(assignment, assignment + 800);
    if (
      !builderText.includes('fixtureWorldChildEnv(') &&
      !builderText.includes('candidateCliEnv(') &&
      !builderText.includes('fixtureTargetEnv(') &&
      !builderText.includes('approvedEnvironment(')
    ) {
      unpinned.push(options);
    }
  }
  return unpinned;
}

/** An absolute producer path in the registry's own relative spelling. */
function asRegisteredPath(absolute: string): string {
  return relative(REPO_ROOT, absolute);
}

/** The producer files this unit file reads, by manifest test path. */
function producerFile(flow: ManifestFlow): string {
  return join(REPO_ROOT, flow.test);
}

describe('FIX-RH-04 owned flow evidence', () => {
  const manifest = readManifest();

  it('FIX-RH-04 resolves each owned writer at its actual write site', () => {
    for (const id of OWNED_FLOWS) {
      const flow = manifest.flows.find((candidate) => candidate.id === id);
      expect(flow, `${id} is not registered in human-flows.json`).toBeDefined();
      if (flow === undefined) continue;
      expect(flow.test, `${id} producer`).toBe(OWNED_PRODUCERS[id]);
      expect(flow.artifact, `${id} artifact`).toBe(join(REGISTERED_EVIDENCE_ROOT, `${id}.json`));

      const file = producerFile(flow);
      const traced = artifactPaths(file);
      expect(traced.source, `${id} keeps no legacy sprint evidence root`).not.toContain(
        'sprint-04-watch-the-move-and-know-it-worked'
      );
      const resolvedFlow = traced.paths.map(flowOf);
      expect(resolvedFlow, `${id} is bound at its own write call`).toContain(id);
      for (const path of traced.paths) {
        expect(path, `${id} writes under the outcome evidence root`).toContain(
          ABSOLUTE_EVIDENCE_ROOT
        );
      }
      const ownPath = traced.paths.find((path) => flowOf(path) === id);
      expect(ownPath, `${id} has an executable write site`).toBeDefined();
      expect(asRegisteredPath(ownPath as string), `${id} registry spelling`).toBe(flow.artifact);
    }
  });

  it('FIX-RH-04 traces the launched CLI to the pinned candidate environment', () => {
    for (const id of OWNED_FLOWS) {
      const file = join(REPO_ROOT, OWNED_PRODUCERS[id]);
      const { source, values } = resolveConstants(file);
      expect(required(values, 'HOLO_TS', file), `${id} pins the candidate CLI path`).toBe(
        CANDIDATE_CLI
      );
      expect(cliLaunchPinned(source, values), `${id} launches the pinned CLI`).toBe(true);
      expect(rawEnvLaunches(source), `${id} never passes a raw process.env`).toEqual([]);
      expect(unpinnedDirectLaunches(source), `${id} pins every direct CLI launch`).toEqual([]);
      expect(unpinnedFixtureCalls(source), `${id} pins every fixture-world child`).toEqual([]);
      expect(
        source.includes("resolve(HERE, '../../../../..')"),
        `${id} derives REPO_ROOT from the candidate file`
      ).toBe(true);
      expect(source, `${id} never resolves REPO_ROOT from cwd`).not.toContain(
        'const REPO_ROOT = resolve(process.cwd()'
      );
    }
    expect(readFileSync(CANDIDATE_CLI, 'utf8').length, 'the candidate CLI exists').toBeGreaterThan(
      0
    );
  });

  it('FIX-RH-04 keeps the two counts selectors on distinct registered files', () => {
    const counts = manifest.flows.find((flow) => flow.id === 'FLOW-MIGR01-counts-side-by-side');
    const mismatch = manifest.flows.find((flow) => flow.id === 'FLOW-MIGR01-mismatch-holds');
    expect(counts, 'counts flow is registered').toBeDefined();
    expect(mismatch, 'mismatch flow is registered').toBeDefined();
    if (counts === undefined || mismatch === undefined) return;
    expect(counts.test, 'both counts flows replay the same producer').toBe(mismatch.test);
    expect(counts.artifact, 'the two counts artifacts are distinct').not.toBe(mismatch.artifact);
    expect(counts.run_cmd).toContain('-t "FLOW-MIGR01-counts-side-by-side"');
    expect(mismatch.run_cmd).toContain('-t "FLOW-MIGR01-mismatch-holds"');

    const traced = artifactPaths(producerFile(counts));
    expect(traced.paths.map(flowOf).sort()).toEqual([counts.id, mismatch.id].sort());
  });

  it('FIX-RH-04 rejects a write site whose flow literal is wrong even with the old literal unused', () => {
    // The old, correct selector is still in the file but nothing uses it; the
    // write site passes the mismatch flow instead. The oracle must fail.
    const broken = `
const FLOW_COUNTS = 'FLOW-MIGR01-counts-side-by-side';
const FLOW_MISMATCH = 'FLOW-MIGR01-mismatch-holds';
const EVIDENCE_ROOT = join(REPO_ROOT, '.tmp', 'oc-move-known-worked', 'e2e-evidence');
function evidenceArtifact(flow) { return join(EVIDENCE_ROOT, \`\${flow}.json\`); }
function writeArtifact(flow, observation) {
  const path = evidenceArtifact(flow);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(observation), 'utf8');
}
function recordObservation(flow, observation) {
  writeArtifact(flow, observation);
}
recordObservation(FLOW_MISMATCH, {});
`;
    const functions = functionBodies(broken);
    const flows = resolveFlowValues(
      'flow',
      'writeArtifact',
      functions,
      new Map([
        ['REPO_ROOT', REPO_ROOT],
        ['FLOW_COUNTS', 'FLOW-MIGR01-counts-side-by-side'],
        ['FLOW_MISMATCH', 'FLOW-MIGR01-mismatch-holds'],
      ]),
      broken
    );
    expect(flows).toEqual(['FLOW-MIGR01-mismatch-holds']);
    expect(flows).not.toContain('FLOW-MIGR01-counts-side-by-side');
  });

  it('FIX-RH-04 rejects broken CLI wiring even with the correct path left unused', () => {
    const broken = `
const HOLO_TS = '/nonexistent/other/packages/platform/src/cli/holo.ts';
const UNUSED_CORRECT = 'packages/platform/src/cli/holo.ts';
function candidateCliEnv(overrides = {}) {
  const env = { ...process.env, ...overrides };
  delete env.HOLO_PRIMARY_ROOT;
  delete env.HOLO_REPO_ROOT;
  env.HOLO_CLI = HOLO_TS;
  return env;
}
function runHolo(args, env = candidateCliEnv()) {
  return execFileAsync(HOLO, args, { cwd: REPO_ROOT, env });
}
`;
    const values = new Map([
      ['HOLO_TS', '/nonexistent/other/packages/platform/src/cli/holo.ts'],
      ['REPO_ROOT', REPO_ROOT],
    ]);
    expect(pinsCandidateCli(broken, values, 'candidateCliEnv')).toBe(false);
  });

  it('FIX-RH-04 pins the fixture harness the indirect children launch through', () => {
    const file = join(REPO_ROOT, FIXTURE_WORLD);
    const { source, values } = resolveConstants(file);
    expect(required(values, 'HOLO_TS', file), 'the harness pins the candidate CLI').toBe(
      CANDIDATE_CLI
    );
    expect(
      pinsCandidateCli(source, values, 'fixtureWorldChildEnv'),
      'the harness clears overrides'
    ).toBe(true);
    expect(cliLaunchPinned(source, values), 'the harness launches with its pinned env').toBe(true);
    expect(source, 'buildFixtureWorld uses the shared pinned builder').toContain(
      'fixtureWorldChildEnv({'
    );
    expect(unpinnedFixtureCalls(source), 'the harness passes its env to the children').toEqual([]);
  });
});

describe('registered flow producers across the outcome', () => {
  it('maps all six registered flows to their producer, artifact and pinned wrapper', () => {
    const manifest = readManifest();
    expect(manifest.flows, 'the outcome registers six flows').toHaveLength(6);
    const artifacts = new Set<string>();
    for (const flow of manifest.flows) {
      expect(
        flow.artifact.startsWith(`${REGISTERED_EVIDENCE_ROOT}/`),
        `${flow.id} artifact lives under the outcome evidence root`
      ).toBe(true);
      expect(flow.artifact, `${flow.id} artifact is named for its flow`).toBe(
        join(REGISTERED_EVIDENCE_ROOT, `${flow.id}.json`)
      );
      expect(artifacts.has(flow.artifact), `${flow.id} artifact is unique`).toBe(false);
      artifacts.add(flow.artifact);

      const file = producerFile(flow);
      const traced = artifactPaths(file);
      const produced = traced.paths.map(flowOf);
      expect(produced, `${flow.id} producer writes its own flow at the write site`).toContain(
        flow.id
      );
      const ownPath = traced.paths.find((path) => flowOf(path) === flow.id);
      expect(ownPath, `${flow.id} producer has an executable write site`).toBeDefined();
      expect(
        asRegisteredPath(ownPath as string),
        `${flow.id} producer matches the registry spelling`
      ).toBe(flow.artifact);

      const { source, values } = resolveConstants(file);
      expect(cliLaunchPinned(source, values), `${flow.id} producer pins the candidate CLI`).toBe(
        true
      );
      expect(rawEnvLaunches(source), `${flow.id} producer never passes raw process.env`).toEqual(
        []
      );
      expect(
        unpinnedDirectLaunches(source),
        `${flow.id} producer pins every direct CLI launch`
      ).toEqual([]);
    }

    const fixtureValues = resolveConstants(join(REPO_ROOT, FIXTURE_WORLD)).values;
    expect(
      pinsCandidateCli(
        resolveConstants(join(REPO_ROOT, FIXTURE_WORLD)).source,
        fixtureValues,
        'fixtureWorldChildEnv'
      ),
      'the shared fixture harness pins the candidate CLI'
    ).toBe(true);
  });
});
