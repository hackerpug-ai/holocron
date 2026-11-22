/**
 * FIX-RH-04B — the flow evidence paths and the candidate CLI are structural.
 *
 * This file is infrastructure-free: it launches no service, opens no database
 * and spawns no CLI. It reads the outcome registry and the producer files from
 * disk and resolves the artifact path each producer's own constants compute.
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
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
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

/** The same root as the producer's own `join(REPO_ROOT, …)` computes it. */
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
    if (character === '(') depth += 1;
    if (character === ')') depth -= 1;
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
    const args = splitArguments(call[2] as string).map((argument) => {
      const value = evaluate(argument, values);
      return value;
    });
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

/** The artifact path a producer's own constants compute for one flow. */
function artifactFromProducer(file: string, flow: string): string {
  const resolved = resolveConstants(file);
  const evidenceRoot = required(resolved.values, 'EVIDENCE_ROOT', file);
  return join(evidenceRoot, `${flow}.json`);
}

/** An absolute producer path in the registry's own relative spelling. */
function asRegisteredPath(absolute: string): string {
  return relative(REPO_ROOT, absolute);
}

/** True when the wrapper pins the candidate CLI after the inherited environment. */
function pinsCandidateCli(source: string): boolean {
  return (
    source.includes("const HOLO_TS = join(REPO_ROOT, 'packages/platform/src/cli/holo.ts');") &&
    source.includes('function candidateCliEnv(') &&
    source.includes('delete env.HOLO_PRIMARY_ROOT;') &&
    source.includes('delete env.HOLO_REPO_ROOT;') &&
    source.includes('env.HOLO_CLI = HOLO_TS;')
  );
}

/** The producer files this unit file reads, by manifest test path. */
function producerFile(flow: ManifestFlow): string {
  return join(REPO_ROOT, flow.test);
}

describe('FIX-RH-04 owned flow evidence', () => {
  const manifest = readManifest();

  it('FIX-RH-04 names each owned writer at its registered artifact path', () => {
    for (const id of OWNED_FLOWS) {
      const flow = manifest.flows.find((candidate) => candidate.id === id);
      expect(flow, `${id} is not registered in human-flows.json`).toBeDefined();
      if (flow === undefined) continue;
      expect(flow.test, `${id} producer`).toBe(OWNED_PRODUCERS[id]);
      expect(flow.artifact, `${id} artifact`).toBe(join(REGISTERED_EVIDENCE_ROOT, `${id}.json`));

      const file = producerFile(flow);
      expect(existsSync(file), `${id} producer file exists`).toBe(true);
      const resolved = resolveConstants(file);
      expect(
        required(resolved.values, 'REPO_ROOT', file),
        `${id} derives the repository from its own file, not the working directory`
      ).toBe(REPO_ROOT);
      expect(resolved.source, `${id} keeps no legacy sprint evidence root`).not.toContain(
        'sprint-04-watch-the-move-and-know-it-worked'
      );
      expect(
        artifactFromProducer(file, id),
        `${id} writer resolves to the registered artifact`
      ).toBe(join(ABSOLUTE_EVIDENCE_ROOT, `${id}.json`));
      expect(asRegisteredPath(artifactFromProducer(file, id)), `${id} registry spelling`).toBe(
        flow.artifact
      );
      expect(
        resolved.source.includes('evidenceArtifact(') || resolved.source.includes('FLOW_ARTIFACT'),
        `${id} has an executable write site`
      ).toBe(true);
    }
  });

  it('FIX-RH-04 pins the candidate CLI in every owned wrapper', () => {
    for (const id of OWNED_FLOWS) {
      const file = join(REPO_ROOT, OWNED_PRODUCERS[id]);
      const resolved = resolveConstants(file);
      expect(required(resolved.values, 'HOLO_TS', file), `${id} pins the candidate CLI path`).toBe(
        CANDIDATE_CLI
      );
      expect(pinsCandidateCli(resolved.source), `${id} overrides every inherited CLI setting`).toBe(
        true
      );
      expect(
        resolved.source.includes("resolve(HERE, '../../../../..')"),
        `${id} derives REPO_ROOT from the candidate file`
      ).toBe(true);
      expect(resolved.source, `${id} never resolves REPO_ROOT from cwd`).not.toContain(
        'const REPO_ROOT = resolve(process.cwd()'
      );
    }
    expect(existsSync(CANDIDATE_CLI), 'the candidate CLI exists').toBe(true);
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
      expect(existsSync(file), `${flow.id} producer exists at ${flow.test}`).toBe(true);
      const resolved = resolveConstants(file);
      expect(resolved.source, `${flow.id} producer names its own flow`).toContain(`'${flow.id}'`);
      expect(
        artifactFromProducer(file, flow.id),
        `${flow.id} producer writes the registered artifact`
      ).toBe(join(ABSOLUTE_EVIDENCE_ROOT, `${flow.id}.json`));
      expect(
        asRegisteredPath(artifactFromProducer(file, flow.id)),
        `${flow.id} producer matches the registry spelling`
      ).toBe(flow.artifact);
      expect(pinsCandidateCli(resolved.source), `${flow.id} producer pins the candidate CLI`).toBe(
        true
      );
    }
  });
});
