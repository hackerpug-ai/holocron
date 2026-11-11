/**
 * The D1 surface the monitor writes through, written structurally.
 *
 * Not a rule and not a probe: this module exists so a module that talks to D1
 * reads what a database is from a file about databases, instead of reading the
 * incident rule to find out. Three declarations, no behavior, no imports.
 */

/** A row as D1 hands it back. */
export type Row = Record<string, unknown>;

/**
 * The D1 surface the monitor needs, written structurally.
 *
 * Declared here rather than imported from `@cloudflare/workers-types` so the
 * monitor's own code — and every file the repository's root typecheck reads —
 * stays free of a second, conflicting set of Workers globals.
 */
export interface D1Statement {
  bind(...values: readonly (string | number | null)[]): D1Statement;
  first<T = Row>(): Promise<T | null>;
  all<T = Row>(): Promise<{ readonly results?: readonly T[] }>;
  run(): Promise<{ readonly success?: boolean }>;
}

/** The one binding the monitor's rule and its heartbeat write through. */
export interface MonitorDatabase {
  prepare(query: string): D1Statement;
}
