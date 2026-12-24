import { z } from 'zod';
import { createSql, type Sql } from '../db/client.ts';
import { loadScopedKeysFromEnv } from '../http/middleware/scoped-key.ts';
import { ArchiveError, openCollection } from '../migrate/archive-journal.ts';
import { readerOrigin } from '../web/link-check.ts';
import { readOldSystemState } from './old-system-pause.ts';
import { safeIdentifier, safeLabel } from './revoked-keys.ts';

type Options = { collectionDir: string; databaseUrl: string; door: string; doorKey: string };
type State = 'in_force' | 'not_in_force' | 'could_not_check';
type Finding = { state: State; found: string };
type Checked = Finding & { kind: 'withdrawal' | 'revocation'; subjectId: string; label: string };
type Withdrawal = {
  kind: 'withdrawal';
  subjectId: string;
  label: string;
  token: string | null;
  sharedAgain: boolean;
};
type Revocation = {
  kind: 'revocation';
  subjectId: string;
  label: string;
  keyHash: string;
  revokedAt: string;
};

const statusSchema = z.object({
  systemId: z.uuid(),
  prepared: z.literal(true),
  paused: z.boolean(),
  pausedAt: z.iso.datetime().nullable(),
  revokedKeys: z.array(
    z.object({
      clientId: z.string(),
      name: z.string(),
      revokedAt: z.iso.datetime(),
      refused: z.boolean(),
    })
  ),
});
type Door = { status: z.infer<typeof statusSchema> } | { error: string };
const unknown = (found: string): Finding => ({ state: 'could_not_check', found });
const broken = (found: string): Finding => ({ state: 'not_in_force', found });
const confirmed = (found: string): Finding => ({ state: 'in_force', found });

async function changes(options: Options) {
  const collection = await openCollection(options.collectionDir);
  const entries: (Withdrawal | Revocation)[] = [];
  const docs = new Map<string, { title: string; sharedAgain: boolean }>();
  const secrets = new Set([options.doorKey, ...Object.values(loadScopedKeysFromEnv())]);
  for await (const doc of collection.rows('documents')) {
    docs.set(doc.id, { title: doc.title || '(untitled)', sharedAgain: doc.is_public === 1 });
    if (doc.share_token) secrets.add(doc.share_token);
  }
  for await (const row of collection.rows('journal')) {
    if (row.class !== 'share') continue;
    const token = row.payload.shareToken;
    if (token) secrets.add(token);
    if (row.op !== 'withdraw') continue;
    const doc = docs.get(row.subjectId);
    if (!doc) throw new ArchiveError('Missing withdrawal document.');
    entries.push({
      kind: 'withdrawal',
      subjectId: row.subjectId,
      label: doc.title,
      token,
      sharedAgain: doc.sharedAgain,
    });
  }
  for await (const key of collection.rows('client_keys')) {
    entries.push({
      kind: 'revocation',
      subjectId: key.clientId,
      label: key.name,
      keyHash: key.keyHash,
      revokedAt: key.revokedAt,
    });
  }
  return { entries, secrets };
}

// Never forward the RN credential to an article, to a redirect, or to the
// archive named in the manifest. Only the supplied old door may answer.
async function identify(origin: string, key: string, systemId: string): Promise<Door> {
  try {
    const res = await fetch(`${origin}/api/way-back/status`, {
      headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (res.status !== 200) {
      const body = await res.json().catch(() => null);
      const reason =
        body?.code === 'KEY_REVOKED'
          ? ' (KEY_REVOKED)'
          : body?.code === 'KEY_CHECK_UNAVAILABLE'
            ? ' (KEY_CHECK_UNAVAILABLE)'
            : '';
      return { error: `Door status returned HTTP ${res.status}${reason}.` };
    }
    const answer = statusSchema.safeParse(await res.json());
    if (!answer.success) return { error: 'Invalid door status.' };
    if (answer.data.systemId !== systemId) return { error: 'Door serves a different database.' };
    return { status: answer.data };
  } catch {
    return {
      error:
        'Could not read door status. The door was unreachable, timed out or returned invalid JSON.',
    };
  }
}

const missing = z.strictObject({
  error: z.literal('not_found'),
  message: z.literal('article not found'),
});
const article = z.object({ title: z.string(), content: z.string(), createdAt: z.number() });
async function checkLink(origin: string, token: string): Promise<Finding> {
  try {
    const url = new URL(`/article/${encodeURIComponent(token)}`, origin);
    if (!url.pathname.startsWith('/article/') || !url.pathname.slice('/article/'.length))
      return unknown('Invalid link.');
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404 && missing.safeParse(await res.json()).success)
      return confirmed('Door answered article not found.');
    if (res.status === 200 && article.safeParse(await res.json()).success)
      return broken('Withdrawn link opens a public article.');
    return unknown(`Unexpected article response (HTTP ${res.status}).`);
  } catch {
    return unknown(
      'Could not read the article response. The door was unreachable, timed out or returned invalid JSON.'
    );
  }
}

async function withdrawal(sql: Sql, origin: string, door: Door, row: Withdrawal): Promise<Finding> {
  const link =
    'error' in door
      ? unknown(door.error)
      : row.token
        ? await checkLink(origin, row.token)
        : confirmed('Door identity confirmed. No previous link.');
  if (row.sharedAgain) return link;
  try {
    const [doc] = await sql`SELECT is_public FROM public.documents WHERE id=${row.subjectId}`;
    if (!doc) return broken(`${link.found} Document missing from the database.`);
    if (doc.is_public) return broken(`${link.found} Document is public under a link.`);
    return { ...link, found: `${link.found} Document is private.` };
  } catch {
    return link.state === 'not_in_force'
      ? link
      : unknown(`${link.found} Could not read document visibility.`);
  }
}

async function revocation(
  sql: Sql,
  door: Door,
  keyHash: string,
  events: Revocation[],
  redact: (name: string) => string
): Promise<Finding> {
  try {
    const [record] =
      await sql`SELECT client_id,name,revoked_at FROM public.revoked_client_keys WHERE key_hash=${keyHash}`;
    if (!record) return broken('Revocation missing from the database.');
    if ('error' in door) return unknown(door.error);
    // Reconciliation keeps one record per digest. It must be one of this
    // key's revocations, and the door must confirm that same record.
    const row = events.find(
      (event) =>
        record.client_id === event.subjectId &&
        record.name === event.label &&
        record.revoked_at.toISOString() === event.revokedAt
    );
    if (!row)
      return broken('The recorded revocation and door refusal do not match a client for this key.');
    const label = redact(row.label);
    const refused = door.status.revokedKeys.some(
      (key) =>
        key.clientId === row.subjectId &&
        (key.name === row.label || key.name === label) &&
        key.revokedAt === row.revokedAt &&
        key.refused
    );
    if (!refused) return broken('The door did not confirm refusal of this recorded client.');
    if (events.length > 1)
      return confirmed(`Shared key recorded and refused by the door under ${label}.`);
    return confirmed('Revocation recorded and client refused by the door.');
  } catch {
    return unknown('Could not check the database revocation record.');
  }
}

export async function verifyInForce(options: Options) {
  const origin = readerOrigin(options.door);
  if (!origin || !options.doorKey.trim())
    throw new ArchiveError('Specify a door origin and HOLO_KEY_RN.');
  const { entries, secrets } = await changes(options).catch(() => {
    throw new ArchiveError('Invalid or damaged collection.');
  });
  const database = new URL(options.databaseUrl);
  database.searchParams.set('default_transaction_read_only', 'on');
  database.searchParams.set('statement_timeout', '5000');
  database.searchParams.set('connect_timeout', '5');
  const state = await readOldSystemState(database.href).catch(() => null);
  const systemId = state?.systemId ?? null;
  const door: Door = systemId
    ? await identify(origin, options.doorKey, systemId)
    : { error: state ? 'Old system is not prepared.' : 'Could not read the database identity.' };
  const checked: Checked[] = [];
  const redact = (name: string) => safeLabel(name, database.href, secrets);
  const sql = createSql(database.href, { max: 1 });
  try {
    const byHash = Map.groupBy(
      entries.filter((entry) => entry.kind === 'revocation'),
      (entry) => entry.keyHash
    );
    const findings = new Map<string, Finding>();
    if (systemId) {
      for (const [hash, events] of byHash) {
        findings.set(hash, await revocation(sql, door, hash, events, redact));
      }
    }
    // Preserve the collection's order and every historical client name.
    for (const entry of entries) {
      const label = redact(entry.label);
      const finding =
        !systemId && 'error' in door
          ? unknown(door.error)
          : entry.kind === 'withdrawal'
            ? await withdrawal(sql, origin, door, entry)
            : (findings.get(entry.keyHash) ?? unknown('Could not check this revocation.'));
      // The same document may have been withdrawn more than once. As in
      // holo links, show up to eight characters and always withhold one.
      if (entry.kind === 'withdrawal' && entry.token) {
        const chars = Array.from(entry.token);
        const prefix = chars.slice(0, Math.min(8, chars.length - 1)).join('');
        finding.found = `${safeIdentifier(prefix, database.href, secrets)}…  ${finding.found}`;
      }
      checked.push({
        kind: entry.kind,
        subjectId: safeIdentifier(entry.subjectId, database.href, secrets),
        label,
        ...finding,
      });
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  const verdict: State = checked.some((item) => item.state === 'not_in_force')
    ? 'not_in_force'
    : 'error' in door || checked.some((item) => item.state === 'could_not_check')
      ? 'could_not_check'
      : 'in_force';
  return { verdict, systemId, checked, ...('error' in door ? { reason: door.error } : {}) };
}
