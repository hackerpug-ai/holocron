import { createHash } from 'node:crypto';
import { createSql, type Sql, type TransactionSql } from '../db/client.ts';
import type { JournalEntry } from '../migrate/archive-journal.ts';

type Revocation = Extract<JournalEntry, { class: 'client-key' }>['payload'] & { clientId: string };
type StoredKey = { key_hash: string; client_id: string; name: string; revoked_at: Date };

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
export function safeIdentifier(value: string, databaseUrl: string, secrets: Iterable<string> = []) {
  const password = new URL(databaseUrl).password;
  let label = value;
  for (const secret of [password, decodeURIComponent(password), ...secrets]) {
    if (secret) label = label.replaceAll(secret, '[redacted]');
  }
  return label
    .replace(/holo_[a-zA-Z0-9_-]{43}|[a-f\d]{64}|mcp-[a-f\d-]{36}/gi, '[redacted]')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
}

// Titles and imported names can quote an older UUID bearer, including
// one that is no longer among the credentials of the door being checked.
export function safeLabel(value: string, databaseUrl: string, secrets: Iterable<string>) {
  return safeIdentifier(value, databaseUrl, secrets).replace(
    /[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}/gi,
    '[redacted]'
  );
}

function refusal(key: StoredKey, databaseUrl: string, secrets: Iterable<string>) {
  const day = key.revoked_at.toISOString().slice(0, 10);
  return {
    error: 'unauthorized',
    code: 'KEY_REVOKED',
    message: `Client ${safeLabel(key.name, databaseUrl, secrets)} was revoked on ${day} UTC.`,
  };
}

// The gate supplies one digest. Status batches the same lookup for every
// listed digest so a scan alone can never attest to a refusal.
async function refusalsFor(
  sql: Sql,
  digests: string[],
  databaseUrl: string,
  secrets: readonly string[]
) {
  const matches = await sql<StoredKey[]>`
    SELECT key_hash,client_id,name,revoked_at FROM public.revoked_client_keys
    WHERE key_hash = ANY(${digests}::text[])
  `;
  return new Map(matches.map((key) => [key.key_hash, refusal(key, databaseUrl, secrets)]));
}

export const unavailable = {
  error: 'unavailable',
  code: 'KEY_CHECK_UNAVAILABLE',
  message: 'Could not check the client key. Try again later.',
};

export async function checkKey(databaseUrl: string, token: string, secrets: readonly string[]) {
  const digest = createHash('sha256').update(token).digest('hex');
  const url = new URL(databaseUrl);
  url.searchParams.set('connect_timeout', '3');
  url.searchParams.set('statement_timeout', '3000');
  const sql = createSql(url.href, { max: 1 });
  try {
    const refusals = await refusalsFor(sql, [digest], databaseUrl, secrets);
    return refusals.get(digest) ?? null;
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
  >`SELECT key_hash,client_id,name,revoked_at FROM public.revoked_client_keys ORDER BY revoked_at,client_id`;
  const refusals = await refusalsFor(
    sql,
    keys.map((key) => key.key_hash),
    databaseUrl,
    secrets
  );
  return keys.map((key) => ({
    clientId: safeIdentifier(key.client_id, databaseUrl, secrets),
    name: safeLabel(key.name, databaseUrl, secrets),
    revokedAt: key.revoked_at.toISOString(),
    refused: Boolean(refusals.get(key.key_hash)),
  }));
}
