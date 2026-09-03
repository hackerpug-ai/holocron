/**
 * Sanctioned Fulcrum ledger reset (FUL-FIX-002).
 *
 * The only caller allowed to empty the 8 append-only tables: open a
 * transaction, SET LOCAL the ledger-reset GUC, TRUNCATE, COMMIT. The GUC
 * cannot leak past COMMIT — a later TRUNCATE on the same connection is refused.
 *
 * Production modules under packages/platform/src/ must never set this GUC.
 */
import type { Sql } from '../../../src/db/client.ts';

export const FULCRUM_APPEND_ONLY_TABLES = [
  'belief_scores',
  'weight_versions',
  'weight_components',
  'domain_tier_versions',
  'domain_tiers',
  'touches',
  'probes',
  'claim_evidence_bindings',
] as const;

export type FulcrumAppendOnlyTable = (typeof FULCRUM_APPEND_ONLY_TABLES)[number];

/** Transaction-scoped opt-in consumed by enforce_append_only() on TRUNCATE. */
export const LEDGER_RESET_GUC = 'fulcrum.allow_ledger_reset';

const TABLE_SET: ReadonlySet<string> = new Set(FULCRUM_APPEND_ONLY_TABLES);

export function quoteLedgerTable(name: string): string {
  if (!TABLE_SET.has(name)) {
    throw new Error(`refusing to interpolate unknown ledger table: ${name}`);
  }
  return `"${name}"`;
}

const APPEND_ONLY_TABLE_RE = /TABLE_APPEND_ONLY:\s+([a-z_]+)\s+is append-only/i;

/** Parse the table named by a TABLE_APPEND_ONLY raise (null when the error is unrelated). */
export function extractAppendOnlyTable(message: string): FulcrumAppendOnlyTable | null {
  const match = APPEND_ONLY_TABLE_RE.exec(message);
  const name = match?.[1];
  if (!name || !TABLE_SET.has(name)) return null;
  return name as FulcrumAppendOnlyTable;
}

export async function showLedgerResetGuc(sql: Sql): Promise<string> {
  const rows = (await sql.unsafe(`SHOW ${LEDGER_RESET_GUC}`)) as Array<Record<string, unknown>>;
  const row = rows[0];
  if (!row) return '';
  const value = row[LEDGER_RESET_GUC];
  return value == null ? '' : String(value);
}

export async function backendPid(sql: Sql): Promise<number> {
  const rows = await sql<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
  const pid = rows[0]?.pid;
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
    throw new Error('pg_backend_pid did not return a live backend id');
  }
  return pid;
}

/**
 * Single sanctioned reset: transaction-scoped opt-in + TRUNCATE of all 8 tables.
 * Session default is fail-closed so SHOW after COMMIT reads off.
 */
export async function resetFulcrumLedger(sql: Sql): Promise<{
  tables: readonly FulcrumAppendOnlyTable[];
}> {
  await sql.unsafe(`SET ${LEDGER_RESET_GUC} = 'off'`);
  await sql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL ${LEDGER_RESET_GUC} = 'on'`);
    const list = FULCRUM_APPEND_ONLY_TABLES.map((name) => quoteLedgerTable(name)).join(', ');
    await tx.unsafe(`TRUNCATE TABLE ${list}`);
  });
  return { tables: FULCRUM_APPEND_ONLY_TABLES };
}
