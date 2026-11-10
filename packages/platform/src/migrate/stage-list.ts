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
 * A registered stage does its work or refuses in its own words; nothing is listed
 * here that would print a line without doing it.
 */
import { EXPORT_STAGE } from './export.ts';
import { D1_IMPORT_STAGE } from './load/d1-import.ts';
import { R2_UPLOAD_STAGE } from './load/r2-upload.ts';
import { EMBED_QUEUE_STAGE } from './load/reembed.ts';
import type { Stage } from './stages.ts';

export const STAGES: readonly Stage[] = [
  EXPORT_STAGE,
  D1_IMPORT_STAGE,
  R2_UPLOAD_STAGE,
  EMBED_QUEUE_STAGE,
];
