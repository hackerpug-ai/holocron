import { createHash } from 'node:crypto';
import { createSql, type Sql, type TransactionSql } from '../db/client.ts';
import type { JournalEntry } from '../migrate/archive-journal.ts';

type Revocation = Extract<JournalEntry, { class: 'client-key' }>['payload'] & { clientId: string };
type StoredKey = { client_id: string; name: string; revoked_at: Date };

export async function recordRevokedKeys(
  tx: TransactionSql,
  rows: Iterable<Revocation> | AsyncIterable<Revocation>
) {
  for await (const row of rows) {
    await tx`INSERT INTO public.revoked_client_keys (key_hash,client_id,name,revoked_at)
    VALUES (${row.keyHash}, ${row.clientId}, ${row.name}, ${row.revokedAt})
    ON CONFLICT (key_hash) DO NOTHING`;
  }
}

// Imported client names and document titles are free text. Keep them on one
// line even for terminal output and never echo credentials quoted in them.
export function safeLabel(value: string, databaseUrl: string, secrets: Iterable<string> = []) {
  const password = new URL(databaseUrl).password;
  let label = value;
  for (const secret of [password, decodeURIComponent(password), ...secrets]) {
    if (secret) label = label.replaceAll(secret, '[redacted]');
  }
  return label.replace(/[a-f\d]{64}/gi, '[redacted]').replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
}

function refusal(key: StoredKey | undefined, databaseUrl: string, secrets: Iterable<string>) {
  if (!key) return null;
  const day = key.revoked_at.toISOString().slice(0, 10);
  return {
    error: 'unauthorized',
    code: 'KEY_REVOKED',
    message: `Client ${safeLabel(key.name, databaseUrl, secrets)} was revoked on ${day} UTC.`,
  };
}

export const unavailable = {
  error: 'unavailable',
  code: 'KEY_CHECK_UNAVAILABLE',
  message: 'Could not check the client key. Try again later.',
};

export async function checkKey(databaseUrl: string, token: string, secrets: readonly string[]) {
  const digest = createHash('sha256').update(token).digest('hex');
  const sql = createSql(databaseUrl, { max: 1 });
  try {
    const [key] = await sql<
      StoredKey[]
    >`SELECT client_id,name,revoked_at FROM public.revoked_client_keys WHERE key_hash=${digest}`;
    return refusal(key, databaseUrl, secrets);
  } catch (error) {
    // A snapshot predating 0053 has neither table. A missing list alone is
    // damage, and permissions or connectivity failures must never admit a key.
    if (error instanceof Error && 'code' in error && error.code === '42P01') {
      const [row] = await sql`SELECT to_regclass('public.way_back_control') IS NULL AND
      to_regclass('public.revoked_client_keys') IS NULL AS unprepared`;
      if (row?.unprepared) return null;
    }
    throw error;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function listRevokedKeys(sql: Sql, databaseUrl: string, secrets: readonly string[]) {
  const keys = await sql<
    StoredKey[]
  >`SELECT client_id,name,revoked_at FROM public.revoked_client_keys ORDER BY revoked_at,client_id`;
  return keys.map((key) => ({
    clientId: safeLabel(key.client_id, databaseUrl, secrets),
    name: safeLabel(key.name, databaseUrl, secrets),
    revokedAt: key.revoked_at.toISOString(),
    refused: refusal(key, databaseUrl, secrets) !== null,
  }));
}
