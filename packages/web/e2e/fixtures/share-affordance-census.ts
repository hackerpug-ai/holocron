/*
 * E2E12-001 — the one in-page share-affordance ruler.
 *
 * page.evaluate serializes ONLY the function body, so every helper lives
 * inside collectShareAffordanceCensus. The ruler attributes each
 * [data-share-affordance] to its nearest [data-share-surface] ancestor and
 * THROWS, never returns a zeroed census, when the route rendered no surface
 * or an affordance has no surface ancestor.
 */

export type ShareAffordanceCensus = {
  route: string;
  /** Count of [data-share-surface] elements on the route. */
  surfaces: number;
  /** Distinct surface values that hold at least one affordance, sorted. */
  kinds: string[];
  /** Every rendered surface kind, including kinds whose affordance count is 0. */
  perKind: Record<string, number>;
  affordances: number;
  orphans: 0;
};

/**
 * Census one route. Refuses rather than reporting a clean zero: a page that
 * rendered no [data-share-surface] must never read as a clean page.
 */
export function collectShareAffordanceCensus(): ShareAffordanceCensus {
  const allowedAffordance = ["pip", "toggle", "copy", "open", "url"];

  const surfaces = document.querySelectorAll("[data-share-surface]");
  if (surfaces.length === 0) {
    throw new Error(
      `no [data-share-surface] rendered on ${location.pathname} - a page that failed to load must never read as a clean page (fail-closed)`,
    );
  }

  const perKind: Record<string, number> = {};
  for (const surface of surfaces) {
    const kind = surface.getAttribute("data-share-surface") ?? "";
    if (perKind[kind] === undefined) {
      perKind[kind] = 0;
    }
  }

  const affordanceEls = document.querySelectorAll("[data-share-affordance]");
  let affordances = 0;
  let orphans = 0;
  for (const el of affordanceEls) {
    const surface = el.closest("[data-share-surface]");
    if (surface === null) {
      orphans += 1;
      continue;
    }
    const value = el.getAttribute("data-share-affordance") ?? "";
    if (!allowedAffordance.includes(value)) {
      throw new Error(
        `[data-share-affordance] on ${location.pathname} has value ${JSON.stringify(value)}, not pip|toggle|copy|open|url (fail-closed)`,
      );
    }
    const kind = surface.getAttribute("data-share-surface") ?? "";
    perKind[kind] = (perKind[kind] ?? 0) + 1;
    affordances += 1;
  }
  if (orphans > 0) {
    throw new Error(
      `${orphans} [data-share-affordance] on ${location.pathname} has no [data-share-surface] ancestor (fail-closed)`,
    );
  }

  const kinds = Object.keys(perKind)
    .filter((kind) => perKind[kind] >= 1)
    .sort();

  return {
    route: location.pathname + location.search,
    surfaces: surfaces.length,
    kinds,
    perKind,
    affordances,
    orphans: 0,
  };
}
