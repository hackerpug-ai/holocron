/**
 * DOOR-013 — the size limits the door states, measured — not read from
 * documentation.
 *
 * Measured 2026-11-02 with wrangler 4.127.1 against the DEPLOYED preview stack
 * (`holocron-archive-preview` D1, reached through the throwaway Worker
 * `holocron-archive-limits-probe`), by `scripts/probe-limits.ts`. The raw
 * artifact is `.tmp/DOOR-013/probe-result.json`:
 *
 *   * `maxAcceptedRowBytes` 8,388,608 — a single TEXT value written through ONE
 *     BOUND PARAMETER (`INSERT INTO probe_scratch (payload) VALUES (?)`), read
 *     back with `length(CAST(payload AS BLOB))`, and verified byte-for-byte.
 *     A literal statement could not carry this: D1 caps a SQL statement at
 *     100 KB. Official docs disagree on this cap — the 2 MB figure is wrong by
 *     4x on this stack.
 *   * `firstRefusedRowBytes` 8,392,704 — the first size D1 refused, with
 *     `D1_ERROR: string or blob too big: SQLITE_TOOBIG`; exactly one 4 KiB probe
 *     step past the largest acceptance, so the boundary is measured, not
 *     bracketed loosely.
 *   * `maxAcceptedRequestBodyBytes` 33,554,432 — the largest request body the
 *     deployed Worker accepted (no refusal up to the probe's 32 MiB ceiling;
 *     the platform's own body limit is higher, so the door declares a cap
 *     rather than relying on the platform to refuse).
 *
 * This file holds numbers and names only. Every cap the door enforces —
 * `store_document`, `research_deliver` and the migration importer's row guard —
 * is read from here, so a size limit is stated at the door and never discovered
 * as a truncated write. Re-measure (`scripts/probe-limits.ts`) before raising
 * any of these.
 */

/** The day the numbers below were measured on the deployed preview stack. */
export const LIMITS_MEASURED_ON = '2026-11-02';

/** The CLI version that produced the measurement. */
export const LIMITS_WRANGLER_VERSION = '4.127.1';

/** The throwaway Worker the measurement ran through. It is deleted after a run. */
export const LIMITS_PROBE_WORKER = 'holocron-archive-limits-probe';

/** The deployed database the measurement wrote to. */
export const LIMITS_PREVIEW_DATABASE = 'holocron-archive-preview';

/**
 * Largest single row value D1 accepted through a bound parameter, in bytes.
 * `firstRefusedRowBytes` was one probe step (4 KiB) above it.
 */
export const MEASURED_MAX_ROW_BYTES = 8_388_608;

/** First row value D1 refused: `SQLITE_TOOBIG`. */
export const MEASURED_FIRST_REFUSED_ROW_BYTES = 8_392_704;

/** Largest request body a deployed Worker accepted, in bytes. */
export const MEASURED_MAX_REQUEST_BODY_BYTES = 33_554_432;

/**
 * The largest `document.content` byte length the door accepts.
 *
 * Derived from the measurement: 8,388,608 - 65,536 = 8,323,072. The 64 KiB of
 * headroom covers the rest of the same row (id, title, category, timestamps,
 * status) and its index entries, so a document that passes this check cannot be
 * refused by D1 after the door has already answered.
 */
export const MAX_ROW_BYTES = 8_323_072;

/**
 * The largest request body the door accepts, in bytes. Equal to the largest body
 * the probe confirmed the deployed Worker accepts; the door refuses above it
 * with `PAYLOAD_TOO_LARGE` rather than letting the platform refuse.
 */
export const MAX_REQUEST_BODY_BYTES = 33_554_432;
