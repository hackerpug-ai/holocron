/**
 * CLEAN-MIGR-01 — two things the move's guidance and its verdict must keep true.
 *
 * 1. The migration passages name the live inventory instead of copying it.
 *    `packages/platform/AGENTS.md` and `docs/code-quality/profile.md` used to say
 *    `27 modules` and list `12 subcommands: …`; that list drifted the moment
 *    `search-rows` registered (MOVE-012). The passages now point at
 *    `MIGRATE_SUBCOMMANDS` in `src/cli/commands/migrate.ts`, at
 *    `holo migrate --help` (which prints that table), and at `src/migrate/`.
 *    This test reads the checked-in files, so restoring either old inventory
 *    fails it.
 *
 * 2. `judgeRun` counts first-place agreement once per exact question. MOVE-013
 *    made that rule; this pins it at the 80% boundary with eleven measured rows
 *    asking six distinct questions: nine agreeing ROWS are four agreeing
 *    QUESTIONS (fail at the five-of-six bar), while ten rows agreeing across five
 *    questions pass. A row-based numerator would pass at 9/11 = 82%.
 *
 * UNIT_TEST_JUSTIFIED: the first test reads two checked-in Markdown files and a
 * TypeScript registry; the second is arithmetic over typed `KnownAnswerVerdict`
 * values passed directly to `judgeRun`. Neither retrieval nor any store changes
 * after the inputs are supplied, so no database, door or embedder is needed. The
 * integration lanes keep their own coverage of how verdicts are produced.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { judgeRun, type KnownAnswerVerdict, sameTopBar } from '../../src/migrate/known-answers.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const PLATFORM_GUIDE = resolve(REPO_ROOT, 'packages/platform/AGENTS.md');
const PROFILE = resolve(REPO_ROOT, 'docs/code-quality/profile.md');
const COMMAND_REGISTRY = resolve(REPO_ROOT, 'packages/platform/src/cli/commands/migrate.ts');
const RUNNER_DIR = resolve(REPO_ROOT, 'packages/platform/src/migrate');
const INTEGRATION_DIR = resolve(REPO_ROOT, 'packages/platform/tests/integration/migrate');

/** `27 modules`, `12 subcommands`, `1,000 modules` — a total the prose must not own. */
const NUMERIC_TOTAL = /\b\d[\d,]*\s+(?:modules?|subcommands?)\b/i;

/** A copied table reads as three or more monospace command names in a comma run. */
const INLINE_INVENTORY = /(?:`[a-z][a-z0-9-]*`\s*,\s*){2,}`[a-z][a-z0-9-]*`/;

/** Join a passage's wrapped lines so one assertion sees one sentence. */
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** One level-2 heading's body, whitespace-normalized across its wrapped lines. */
function headingSection(markdown: string, heading: string): string {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start === -1) throw new Error(`no "## ${heading}" section in the Markdown file`);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6} /.test(line)) break;
    body.push(line);
  }
  return normalize(body.join('\n'));
}

/** One package's bullet in the profile's Architecture list, wrapped lines joined. */
function architectureRow(markdown: string, packagePath: string): string {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`- \`${packagePath}\``));
  if (start === -1) throw new Error(`the profile's Architecture list has no ${packagePath} row`);
  const body: string[] = [];
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (index > start && (line.startsWith('- ') || line.startsWith('#') || line.trim() === '')) {
      break;
    }
    body.push(line);
  }
  return normalize(body.join('\n'));
}

describe('migration docs — name the live inventory, never copy it', () => {
  it('migration docs point to the command registry and runner directory', () => {
    const guide = readFileSync(PLATFORM_GUIDE, 'utf8');
    const profile = readFileSync(PROFILE, 'utf8');
    const guidePassage = normalize(
      `${headingSection(guide, 'What lives here')} ${headingSection(
        guide,
        'The second home: a subcommand'
      )}`
    );
    const profilePassage = architectureRow(profile, 'packages/platform');

    // An empty or unrelated passage must never pass for guidance.
    expect(guidePassage.length).toBeGreaterThan(160);
    expect(profilePassage.length).toBeGreaterThan(80);
    expect(guidePassage).toContain('tests/integration/migrate/');
    expect(guidePassage).toContain('holo migrate --help');
    expect(profilePassage).toContain('packages/platform/src/migrate/');
    expect(profilePassage).toContain('packages/platform/src/cli/commands/migrate.ts');
    expect(profilePassage).toContain('STAGES');

    for (const passage of [guidePassage, profilePassage]) {
      expect(passage).toContain('MIGRATE_SUBCOMMANDS');
      expect(passage).toContain('src/migrate/');
      expect(passage).toContain('src/cli/commands/migrate.ts');
      expect(passage).not.toMatch(NUMERIC_TOTAL);
      expect(passage).not.toMatch(INLINE_INVENTORY);
    }

    // Both references resolve to the files they name, and the registry they name
    // really is where the subcommands register.
    expect(existsSync(COMMAND_REGISTRY)).toBe(true);
    expect(existsSync(RUNNER_DIR)).toBe(true);
    expect(existsSync(INTEGRATION_DIR)).toBe(true);
    const registry = readFileSync(COMMAND_REGISTRY, 'utf8');
    expect(registry).toContain('export const MIGRATE_SUBCOMMANDS');
    expect(registry).toContain('export function migrateUsageLines');
  });

  it('rejects the stale totals and the copied subcommand list', () => {
    const stale =
      'src/migrate/ is the runner — 27 modules. The group has 12 subcommands: ' +
      '`inventory`, `blobs`, `writers`, `snapshot`.';

    expect(stale).toMatch(NUMERIC_TOTAL);
    expect(stale).toMatch(INLINE_INVENTORY);
    expect('`MIGRATE_SUBCOMMANDS` in `src/cli/commands/migrate.ts`').not.toMatch(INLINE_INVENTORY);
  });
});

const DOOR = 'https://holocron-archive-rehearsal.example/mcp';
const OLD_SYSTEM = 'snapshot /tmp/holocron-snapshot';

const QUESTION_A = 'how do I rotate the provider key';
const QUESTION_B = 'where is the snapshot written';
const QUESTION_C = 'which index serves vector search';
const QUESTION_D = 'what does parity compare';
const QUESTION_E = 'when does the embedding job run';
const QUESTION_F = 'how are share links carried across';

type RowSpec = {
  readonly id: string;
  readonly query: string;
  readonly documentId: string;
  readonly agrees: boolean;
  readonly meaningAlone?: boolean;
  readonly lexicalMatches?: number;
};

/** One found row whose same-top flag always matches its two first ids. */
function foundRow(spec: RowSpec): KnownAnswerVerdict {
  const oldTop = `old-top-${spec.documentId}`;
  const newTop = spec.agrees ? oldTop : `new-top-${spec.documentId}`;
  return {
    id: spec.id,
    query: spec.query,
    documentId: spec.documentId,
    documentTitle: `Document ${spec.documentId}`,
    foundAt: 1,
    newTop,
    oldTop,
    sameTop: newTop === oldTop,
    lexicalMatches: spec.lexicalMatches ?? 0,
    meaningAlone: spec.meaningAlone ?? false,
    newTitle: `Document ${spec.documentId}`,
    oldTitle: `Document ${spec.documentId}`,
  };
}

/**
 * Eleven found rows in file order: six ask question A (one document each), then
 * B, C, D, E and F once. A–D agree on the old system's first document; E and F
 * come back with a different one. One row is meaning-alone and a different row
 * has a word match, so only the distinct-question rule can fail.
 */
const ELEVEN_ROWS: readonly KnownAnswerVerdict[] = [
  foundRow({
    id: 'q01',
    query: QUESTION_A,
    documentId: 'doc-a1',
    agrees: true,
    meaningAlone: true,
  }),
  foundRow({
    id: 'q02',
    query: QUESTION_A,
    documentId: 'doc-a2',
    agrees: true,
    lexicalMatches: 4,
  }),
  foundRow({ id: 'q03', query: QUESTION_A, documentId: 'doc-a3', agrees: true }),
  foundRow({ id: 'q04', query: QUESTION_A, documentId: 'doc-a4', agrees: true }),
  foundRow({ id: 'q05', query: QUESTION_A, documentId: 'doc-a5', agrees: true }),
  foundRow({ id: 'q06', query: QUESTION_A, documentId: 'doc-a6', agrees: true }),
  foundRow({ id: 'q07', query: QUESTION_B, documentId: 'doc-b1', agrees: true }),
  foundRow({ id: 'q08', query: QUESTION_C, documentId: 'doc-c1', agrees: true }),
  foundRow({ id: 'q09', query: QUESTION_D, documentId: 'doc-d1', agrees: true }),
  foundRow({ id: 'q10', query: QUESTION_E, documentId: 'doc-e1', agrees: false }),
  foundRow({ id: 'q11', query: QUESTION_F, documentId: 'doc-f1', agrees: false }),
];

/** E's first ids now agree, and its same-top flag follows the ids. */
function withEAgreeing(rows: readonly KnownAnswerVerdict[]): KnownAnswerVerdict[] {
  return rows.map((row) => {
    if (row.id !== 'q10') return row;
    const oldTop = row.newTop;
    return { ...row, oldTop, sameTop: oldTop !== null };
  });
}

describe('judgeRun — same-top counts once per exact question', () => {
  it('judgeRun counts repeated questions once at the five-of-six bar', () => {
    expect(sameTopBar(6)).toBe(5);

    const fourAgree = judgeRun({ door: DOOR, oldSystem: OLD_SYSTEM, verdicts: ELEVEN_ROWS });
    expect(fourAgree.searches).toHaveLength(11);
    expect(fourAgree.found).toBe(11);
    expect(fourAgree.sameTop).toBe(9);
    expect(fourAgree.distinctQuestions).toBe(6);
    expect(fourAgree.sameTopDistinct).toBe(4);
    expect(fourAgree.sameTopBar).toBe(5);
    expect(fourAgree.passed).toBe(false);
    expect(fourAgree.reasons).toEqual([
      "only 4 of 6 distinct questions have the old system's top document; at least 5 of 6 must",
    ]);

    const fiveAgree = judgeRun({
      door: DOOR,
      oldSystem: OLD_SYSTEM,
      verdicts: withEAgreeing(ELEVEN_ROWS),
    });
    expect(fiveAgree.found).toBe(11);
    expect(fiveAgree.sameTop).toBe(10);
    expect(fiveAgree.distinctQuestions).toBe(6);
    expect(fiveAgree.sameTopDistinct).toBe(5);
    expect(fiveAgree.sameTopBar).toBe(5);
    expect(fiveAgree.passed).toBe(true);
    expect(fiveAgree.reasons).toEqual([]);
  });
});
