/**
 * The one reader for what wrangler prints.
 *
 * `wrangler versions upload` answers with decorated, ANSI-coloured lines, and
 * `wrangler.jsonc` is JSONC rather than JSON. Every reader of either — this
 * package's promotion script, the sprint-06 proofs and the test harness that
 * drives the operator CLI — reads through here, so one spelling of the JSONC
 * strip and one spelling of the `Prefix: value` scan exist in the tree instead
 * of a copy per caller that can drift from the others.
 *
 * Nothing here judges anything: it reads text wrangler really printed, and a
 * caller that reads no line gets `null` rather than an invented value.
 */
import { readFileSync } from 'node:fs';

/** ANSI escapes, stripped before an output line is read. */
export const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** A 36-character UUID: the only shape a version id has. */
export const VERSION_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/**
 * `wrangler.jsonc` is JSONC. This package keeps its comments on their own lines
 * and never uses block comments, so dropping `//`-prefixed lines and trailing
 * commas is enough — the `https://` inside a var value survives untouched.
 */
export function readWranglerJsonc(file) {
  const stripped = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n')
    .replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped);
}

/** The value that follows `prefix` on its own line, stripped of ANSI escapes. */
export function lineValue(output, prefix) {
  const plain = output.replace(ANSI_ESCAPE, '');
  const line = plain
    .split('\n')
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith(prefix));
  return line === undefined ? null : line.slice(prefix.length).trim();
}

/** Both streams of one finished command, so a reader suits whichever one it wrote to. */
export function both(result) {
  return `${result.stdout}${result.stderr}`;
}
