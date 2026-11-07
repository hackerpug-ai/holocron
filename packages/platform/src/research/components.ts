/**
 * Frozen component vocabulary for a research run.
 * Callers enforce depth/breadth floors; this module only freezes + detects mutation.
 */
import { createHash } from 'node:crypto';

/**
 * The frozen vocabulary's slug form, and only these two shapes:
 *
 *   - lower-case words joined by dashes (`durable-evidence`, `alpha`), 2 to 49 chars;
 *   - the mission's own numbered component names (`component_1` … `component_999`),
 *     which is what `--components <n>` generates and what the standing-digest evidence
 *     builder already writes.
 *
 * Nothing else widens: `component_`, `component_1x`, `_leading` and `Bad_Slug` all stay
 * out.
 */
const SLUG_RE = /^(?:[a-z0-9][a-z0-9-]{1,48}|component_[1-9][0-9]{0,2})$/;

export type FrozenComponents = {
  readonly components: readonly string[];
  readonly hash: string;
};

function sortedUnique(components: string[]): string[] {
  return [...new Set(components)].sort();
}

function hashSorted(components: string[]): string {
  return createHash('sha256')
    .update(JSON.stringify(sortedUnique(components)))
    .digest('hex');
}

function assertValidSlug(slug: string): void {
  if (!SLUG_RE.test(slug)) {
    throw new Error(`invalid component slug: ${slug}`);
  }
}

export function freezeComponents(components: string[]): FrozenComponents {
  for (const slug of components) {
    assertValidSlug(slug);
  }
  const unique = sortedUnique(components);
  return Object.freeze({
    components: Object.freeze([...unique]),
    hash: hashSorted(unique),
  });
}

export function assertComponentsFrozen(frozen: FrozenComponents, current: string[]): void {
  if (hashSorted(current) !== frozen.hash) {
    throw new Error('RESEARCH_COMPONENTS_MUTATED');
  }
}
