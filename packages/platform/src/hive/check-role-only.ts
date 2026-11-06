/**
 * HIVE-005 — the role-only build check over the hive's real import graph.
 *
 * The hive runs on a host that is not a device: its code must name ROLES, never a
 * machine, a fleet model or a model-server port. This check walks the modules the
 * hive actually loads — every `src/hive/*.ts`, its operator CLI commands and
 * `mission/runtime.ts`, following static and dynamic RELATIVE imports — and reads
 * every string, template and regular-expression literal in them. Comments are not
 * literals, so a comment may still name a port for a human reader.
 *
 * What fails, unless an exact (file, literal) pair is listed as device-only:
 *   - a machine name   `inference` + a digit, `kamino`, `holocrons-mbp`, `ts.net`
 *                      (and its escaped form inside a regular expression)
 *   - a fleet port     `:4545`, `:4546`, `:8003`
 *   - a fleet model    `qwen`, `devstral`, `muse-glimmer`, case-insensitively
 * A machine-name finding is never excepted: the owner's rule is that no machine
 * name appears in code the hive or its commands load.
 *
 * Two more failures: an exception whose literal is no longer in its file reads
 * `stale exception: <file>` (the reason for it is gone), and the check fails if
 * this module itself is reached from a root — it is a build check, not a hive
 * module, and a root that imports it would ship a scanner onto the host.
 *
 * Usage:
 *   bun packages/platform/src/hive/check-role-only.ts
 *   role-only: 0 findings
 *
 *   bun packages/platform/src/hive/check-role-only.ts --src packages/platform/src
 *   packages/platform/src/inference/resolve-model.ts:12 'inference2'
 *   role-only: 1 findings
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

/** The three kinds of literal the hive may not carry, and its two structural failures. */
export type FindingKind = 'machine' | 'port' | 'model' | 'self' | 'stale-exception';

export interface RoleOnlyFinding {
  /** The file, relative to the working directory when it lives there. */
  readonly file: string;
  /** The 1-based line; 0 for a whole-file finding. */
  readonly line: number;
  /** The literal as printed: `'text'`, or `/source/flags` for a regular expression. */
  readonly literal: string;
  readonly kind: FindingKind;
}

export interface RoleOnlyReport {
  /** Every file the walk reached, relative to the source root, sorted. */
  readonly files: string[];
  readonly findings: RoleOnlyFinding[];
  /** The exception list entries whose literal is no longer in its file. */
  readonly staleExceptions: string[];
}

/**
 * One literal the hive may load because hive mode never takes its path.
 *
 * `reason` says which device-only path it is. The pair is exact: the same literal
 * in any other file, or another literal in this one, is still a finding.
 */
interface DeviceOnlyException {
  readonly file: string;
  readonly literal: string;
  readonly reason: string;
}

/**
 * The device-mode sites the hive's import graph reaches. Each is a fallback on a
 * path hive mode does not take: a process started with `HOLO_HIVE_HOME` resolves
 * its endpoint from the host's fleet document before any of these runs.
 */
const DEVICE_ONLY_EXCEPTIONS: readonly DeviceOnlyException[] = [
  {
    file: 'http/health.ts',
    literal: 'http://127.0.0.1:4545',
    reason: 'the device health probe target: the hive reports its own readiness',
  },
  {
    file: 'inference/embed.ts',
    literal: 'http://127.0.0.1:4545/v1',
    reason: 'device-mode embed fallback: hive mode takes the host router endpoint instead',
  },
  {
    file: 'inference/rerank.ts',
    literal: 'http://127.0.0.1:4545/v1',
    reason: 'device-mode rerank fallback: the hive does not rerank',
  },
  {
    file: 'inference/telemetry.ts',
    literal: 'http://127.0.0.1:4545/v1',
    reason: 'configuredFleetEndpoint: the device default a hive-mode row never records',
  },
  {
    file: 'mastra.ts',
    literal: 'http://127.0.0.1:4545/v1',
    reason: 'the device Mastra instance default: the hive builds its instance from its env',
  },
];

/** `inference` plus a digit, or a named machine, in either plain or escaped form. */
const MACHINE_PATTERNS: readonly RegExp[] = [
  /inference[0-9]/i,
  /kamino/i,
  /holocrons-mbp/i,
  /ts\.net/i,
  /ts\\\.net/i,
];

/** Router and model-server ports, as they are written in a literal. */
const PORT_PATTERNS: readonly RegExp[] = [/:(?:4545|4546|8003)(?![0-9])/];

/** Fleet model names, which a hive call never spells. */
const MODEL_PATTERNS: readonly RegExp[] = [/qwen/i, /devstral/i, /muse-glimmer/i];

/** This module: a root that reaches it is a hive module shipping a scanner. */
const SELF = 'check-role-only.ts';

/** Roots that are not `hive/*.ts`: the CLI commands and the mission runtime. */
const EXTRA_ROOT_GLOBS: readonly RegExp[] = [/^hive\.ts$/, /^hive-.*\.ts$/];

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function listDir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** Every file the walk starts from, in `hive/`, `cli/commands/` and `mission/`. */
export function roleOnlyRoots(srcDir: string): string[] {
  const roots: string[] = [];

  for (const name of listDir(join(srcDir, 'hive')).sort()) {
    if (!name.endsWith('.ts') || name.endsWith('.test.ts') || name === SELF) continue;
    roots.push(join(srcDir, 'hive', name));
  }

  const commands = join(srcDir, 'cli', 'commands');
  for (const name of listDir(commands).sort()) {
    if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
    if (!EXTRA_ROOT_GLOBS.some((pattern) => pattern.test(name))) continue;
    roots.push(join(commands, name));
  }

  const runtime = join(srcDir, 'mission', 'runtime.ts');
  if (isFile(runtime)) roots.push(runtime);

  return roots;
}

/** The literal text of a string, template or regular-expression node, or `null`. */
function literalOf(node: ts.Node): { text: string; printed: string } | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return { text: node.text, printed: `'${node.text}'` };
  }
  if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
    return { text: node.text, printed: `'${node.text}'` };
  }
  const literal = node as ts.Node & { text?: unknown };
  // A regular-expression literal's `text` is its pattern source, without slashes.
  if (
    ts.isRegularExpressionLiteral?.(node) === true &&
    typeof literal.text === 'string' &&
    literal.text.length > 0
  ) {
    return { text: literal.text, printed: `/${literal.text}/` };
  }
  return null;
}

/** Every literal in one file, in source order, with its 1-based line. */
function literalsOf(sf: ts.SourceFile): Array<{ text: string; printed: string; line: number }> {
  const found: Array<{ text: string; printed: string; line: number }> = [];
  const visit = (node: ts.Node): void => {
    const literal = literalOf(node);
    if (literal !== null) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      found.push({ ...literal, line: line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/** A parsed file: its literals, and the relative module specifiers it imports. */
interface ParsedFile {
  readonly literals: Array<{ text: string; printed: string; line: number }>;
  readonly specifiers: Array<{ text: string; line: number }>;
}

const parsed = new Map<string, ParsedFile>();

function parse(path: string): ParsedFile {
  const cached = parsed.get(path);
  if (cached !== undefined) return cached;

  const sf = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );

  const specifiers: Array<{ text: string; line: number }> = [];
  const addSpecifier = (node: ts.Node | undefined): void => {
    if (node === undefined || !ts.isStringLiteralLike(node)) return;
    const text = node.text;
    if (!text.startsWith('.')) return;
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    specifiers.push({ text, line: line + 1 });
  };

  const visit = (node: ts.Node): void => {
    // Static: `import … from './x'`, `import './x'`, `export … from './x'`.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      addSpecifier(node.moduleSpecifier);
    }
    // Dynamic: `import('./x')` and `await import('./x')`.
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [first] = node.arguments;
      if (first !== undefined && ts.isStringLiteralLike(first)) {
        const text = first.text;
        if (text.startsWith('.')) {
          const { line } = sf.getLineAndCharacterOfPosition(first.getStart(sf));
          specifiers.push({ text, line: line + 1 });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  const file: ParsedFile = { literals: literalsOf(sf), specifiers };
  parsed.set(path, file);
  return file;
}

/** The real file a relative specifier names: `.ts`, `.tsx`, `/index.ts`, `.js` → `.ts`. */
function resolveSpecifier(from: string, specifier: string): string | null {
  const base = resolve(dirname(from), specifier);
  const stem = base.replace(/\.(?:js|jsx)$/, '');
  for (const candidate of [
    base,
    `${stem}.ts`,
    `${stem}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
    join(stem, 'index.ts'),
  ]) {
    if (isFile(candidate)) return candidate;
  }
  return null;
}

/** The files the hive loads, reached from its roots through relative imports. */
export function roleOnlyGraph(srcDir: string): string[] {
  const reached = new Set<string>();
  const queue = roleOnlyRoots(srcDir);

  while (queue.length > 0) {
    const path = queue.pop() as string;
    if (reached.has(path)) continue;
    reached.add(path);
    const file = parse(path);
    for (const specifier of file.specifiers) {
      const target = resolveSpecifier(path, specifier.text);
      if (target !== null && !reached.has(target)) queue.push(target);
    }
  }

  return [...reached].sort();
}

/** The path a reader sees: relative to the working directory when it lives there. */
function displayPath(path: string, cwd: string): string {
  const inside = path === cwd || path.startsWith(`${cwd}${sep}`);
  return inside ? relative(cwd, path) : path;
}

function kindOf(text: string): Exclude<FindingKind, 'self' | 'stale-exception'> | null {
  if (MACHINE_PATTERNS.some((pattern) => pattern.test(text))) return 'machine';
  if (PORT_PATTERNS.some((pattern) => pattern.test(text))) return 'port';
  if (MODEL_PATTERNS.some((pattern) => pattern.test(text))) return 'model';
  return null;
}

/**
 * The whole check: the graph, its findings, and the exception entries that no
 * longer describe anything.
 */
export function checkRoleOnly(options: { srcDir: string; cwd?: string }): RoleOnlyReport {
  const srcDir = resolve(options.srcDir);
  const cwd = options.cwd ?? process.cwd();
  const graph = roleOnlyGraph(srcDir);
  const findings: RoleOnlyFinding[] = [];

  const excepted = new Set(
    DEVICE_ONLY_EXCEPTIONS.map((entry) => `${entry.file}\u0000${entry.literal}`)
  );

  for (const path of graph) {
    const relativeToSrc = relative(srcDir, path).split(sep).join('/');
    if (relativeToSrc.endsWith(`/${SELF}`) || relativeToSrc === SELF) {
      findings.push({
        file: displayPath(path, cwd),
        line: 1,
        literal: SELF,
        kind: 'self',
      });
      continue;
    }
    for (const literal of parse(path).literals) {
      const kind = kindOf(literal.text);
      if (kind === null) continue;
      // A machine name is never excepted: no machine may appear in hive code.
      if (kind !== 'machine' && excepted.has(`${relativeToSrc}\u0000${literal.text}`)) continue;
      findings.push({
        file: displayPath(path, cwd),
        line: literal.line,
        literal: literal.printed,
        kind,
      });
    }
  }

  // An exception whose literal is no longer in its file no longer describes a
  // device-only path, so it fails rather than sitting there looking enforced.
  const staleExceptions: string[] = [];
  for (const entry of DEVICE_ONLY_EXCEPTIONS) {
    const path = join(srcDir, entry.file);
    const present = isFile(path) && parse(path).literals.some((l) => l.text === entry.literal);
    if (!present) staleExceptions.push(entry.file);
  }

  const sorted = [...findings].sort((a, b) =>
    a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1
  );

  return {
    files: graph.map((path) => relative(srcDir, path).split(sep).join('/')),
    findings: sorted,
    staleExceptions: [...new Set(staleExceptions)].sort(),
  };
}

/** The lines a run prints: one per finding and stale exception, then the count. */
export function reportLines(report: RoleOnlyReport): string[] {
  const lines: string[] = [];
  for (const finding of report.findings) {
    lines.push(`${finding.file}:${finding.line} ${finding.literal}`);
  }
  for (const file of report.staleExceptions) {
    lines.push(`stale exception: ${file}`);
  }
  lines.push(`role-only: ${report.findings.length + report.staleExceptions.length} findings`);
  return lines;
}

function srcArgument(argv: readonly string[]): string {
  const at = argv.indexOf('--src');
  if (at === -1) return resolve(import.meta.dirname, '..');
  const value = argv[at + 1];
  if (value === undefined || value.length === 0) {
    throw new Error('--src needs a directory');
  }
  return isAbsolute(value) ? value : resolve(process.cwd(), value);
}

if (import.meta.main) {
  const report = checkRoleOnly({ srcDir: srcArgument(process.argv.slice(2)) });
  const lines = reportLines(report);
  for (const line of lines) process.stdout.write(`${line}\n`);
  if (report.findings.length + report.staleExceptions.length > 0) process.exit(1);
}
