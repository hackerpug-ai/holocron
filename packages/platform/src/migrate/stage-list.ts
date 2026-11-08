/**
 * MOVE-011 — the rehearsal's stage registry.
 *
 * This array is the ONE place a stage registers itself; the runner reads it as
 * its default list and sorts it by `order`, so the order the records land in
 * never changes the run order. Each task adds its own entry with its own `order`:
 *
 * - MOVE-005 adds `export` (order 10);
 * - LOAD-002 adds `d1-import` (order 20);
 * - LOAD-004 adds `r2-upload` (order 30);
 * - LOAD-005 adds `embed-queue` (order 40).
 *
 * It is empty today on purpose: no stage exists in `packages/platform` yet, and a
 * registered stage that did not do its work would be worse than none.
 */
import type { Stage } from './stages.ts';

export const STAGES: readonly Stage[] = [];
