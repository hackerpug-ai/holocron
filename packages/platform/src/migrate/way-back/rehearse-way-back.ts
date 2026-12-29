import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, realpathSync, rmSync, writeSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { sha256Hex } from '../../blob/utils.ts';
import { doorUrl, readArchiveConfig } from '../../cli/commands/clients.ts';
import { safeLabel } from '../../way-back/revoked-keys.ts';
import { localRows, namedArchives, type ShareTarget } from '../../web/share-state.ts';
import { readArchiveStatus, startJournal } from '../archive-journal.ts';
import { DocumentRowSchema } from '../bundle.ts';
import { DoorRefusedError, openDoor } from '../known-answers.ts';
import { createCfApi } from '../load/cf-api.ts';
import { snapshotPaths } from '../snapshot-layout.ts';
import { MIGRATE_EXIT, MigrateError, openSource, type SourceRow } from '../source.ts';
import { abandonmentPath } from './abandon.ts';
import { startOldDoor } from './old-door.ts';
import {
  type OldSide,
  openOldSide,
  readServingSide,
  restoreOldSide,
  setServingSide,
} from './old-side.ts';
import { documentDifferences } from './reconcile.ts';
import { stepLine, WAY_BACK_STEPS } from './steps.ts';

// Only messages constructed for the operator may leave this command.
// Parser, database and child process errors can contain credentials.
class RehearsalError extends MigrateError {}

const usage =
  'holo migrate rehearse-way-back --source <snapshot or loopback postgres URL> [--blobs <dir>] --old <new directory> (--local | --env rehearsal) --update <document id> --withdraw <shared document id> [--replace <window id>] [--json]. Set HOLO_ARCHIVE_KEY and, for --local, HOLO_ARCHIVE_PERSIST_TO.';

function refuse(reason: string): never {
  throw new RehearsalError(reason, MIGRATE_EXIT.refused);
}

function options(argv: readonly string[]) {
  const string = { type: 'string' } as const;
  const { values, tokens } = parseArgs({
    args: [...argv],
    tokens: true,
    options: {
      source: string,
      blobs: string,
      old: string,
      local: { type: 'boolean' },
      env: string,
      update: string,
      withdraw: string,
      replace: string,
    },
  });
  const { source, old, blobs, update, withdraw, replace, env, local } = values;
  if (
    !source ||
    !old ||
    !update ||
    !withdraw ||
    !!local === (env !== undefined) ||
    new Set(tokens.map((t) => (t.kind === 'option' ? t.name : null))).size !== tokens.length ||
    Object.values(values).some((value) => typeof value === 'string' && !value.trim())
  )
    refuse(usage);
  if (update === withdraw) refuse('Choose different documents for --update and --withdraw.');
  const key = process.env.HOLO_ARCHIVE_KEY?.trim();
  if (!key) refuse('Set HOLO_ARCHIVE_KEY for the archive pause check.');
  const config = readArchiveConfig();
  let target: ShareTarget;
  let url: string;
  if (local) {
    const path = process.env.HOLO_ARCHIVE_PERSIST_TO;
    if (!path || !existsSync(path)) refuse(usage);
    target = { persistTo: realpathSync(path) };
    url = doorUrl({ kind: 'local' }, config);
  } else {
    if (env !== 'rehearsal' || !namedArchives().some((a) => a.label === env))
      refuse('Use --local or --env rehearsal. Production is refused.');
    target = { env };
    url = doorUrl({ kind: 'environment', name: env }, config);
    if (
      new URL(url).protocol !== 'https:' ||
      new URL(url).origin === new URL(doorUrl({ kind: 'production' }, config)).origin
    )
      refuse('Refused production door.');
  }
  const database = /^[a-z][a-z\d+.-]*:/i.test(source);
  if (database) {
    const address = new URL(source);
    if (
      !blobs ||
      !['postgres:', 'postgresql:'].includes(address.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) ||
      address.search ||
      address.hash
    )
      refuse(usage);
  }
  const root = database ? dirname(resolve(blobs ?? '')) : realpathSync(source);
  if (existsSync(abandonmentPath(snapshotPaths(root), env ?? 'local')))
    refuse('This archive copy is marked abandoned.');
  if (
    !database &&
    'persistTo' in target &&
    (target.persistTo === root || target.persistTo.startsWith(root + sep))
  )
    refuse('Keep archive storage outside the snapshot.');
  if (existsSync(old)) refuse('Choose a new directory for --old.');
  return {
    source: database ? new URL(source).href : root,
    dir: resolve(old),
    blobs,
    database,
    target,
    url,
    key,
    update,
    withdraw,
    replace,
    flags: local ? ['--local'] : ['--env', 'rehearsal'],
  };
}
type Input = ReturnType<typeof options>;

function reader(target: ShareTarget): (sql: string) => Promise<unknown[]> {
  if ('persistTo' in target) return async (sql) => localRows(target.persistTo, sql);
  const named = namedArchives().find((a) => a.label === target.env);
  if (!named) refuse(usage);
  const api = createCfApi({ accountId: named.accountId });
  return (sql) => api.rows(named.databaseId, sql);
}

type Client = Awaited<ReturnType<typeof openDoor>>['client'];
function ask(client: Client, name: string, args: Record<string, unknown>) {
  return client.request(
    { method: 'tools/call', params: { name, arguments: args } },
    CallToolResultSchema
  );
}

// A fresh, nonexistent id exercises write admission without making a change.
async function checkDoor(input: Input) {
  const denied = 'The pause check needs HOLO_ARCHIVE_KEY with archive:read and archive:write.';
  // Even an MCP handshake stamps last_used_at. Reject unusable keys on
  // the selected database before presenting one to the running door.
  const hash = sha256Hex(Buffer.from(input.key));
  const [key] = await reader(input.target)(
    `SELECT scopes FROM client_keys WHERE key_hash='${hash}' AND revoked_at IS NULL`
  );
  if (!key) refuse(denied);
  const scopes = z
    .array(z.string())
    .parse(JSON.parse(z.object({ scopes: z.string() }).parse(key).scopes));
  if (!scopes.includes('archive:read') || !scopes.includes('archive:write')) refuse(denied);
  const { client } = await openDoor(input.url, input.key).catch((error) => {
    if (error instanceof DoorRefusedError && error.refusals.length) refuse(denied);
    throw error;
  });
  try {
    const read = await ask(client, 'list_documents', { limit: 1 });
    if (!Array.isArray(read.structuredContent?.documents)) refuse(denied);
    const probe = await ask(client, 'update_document', { documentId: randomUUID() });
    const first = probe.content[0];
    if (!probe.isError || first?.type !== 'text' || JSON.parse(first.text).code !== 'NOT_FOUND')
      refuse(denied);
  } finally {
    await client.close();
  }
}

async function checkWindow({ target, replace }: Input) {
  const state = await readArchiveStatus(target);
  if (state.pausedAt) refuse('Archive writes are paused.');
  if (replace && replace !== state.windowId) refuse('--replace does not name the current window.');
  if (state.windowId && (state.rowCount || state.startSeq !== state.lastSeq)) {
    const dirty =
      'The journal window already contains changes. Reload a clean rehearsal archive before using --replace.';
    if (!replace || state.startSeq === null || state.rowCount !== state.lastSeq - state.startSeq)
      refuse(dirty);
    // A reset leaves the journal intact. Replacement requires evidence of a
    // new load after any earlier edits, withdrawals or revocations. The
    // document comparison below also requires that load to match the source.
    const remaining = await reader(target)(`SELECT 1 FROM documents WHERE id NOT IN (
      SELECT subject_id FROM mutation_journal WHERE op='save' AND seq >
        (SELECT coalesce(max(seq),${state.startSeq}) FROM mutation_journal
          WHERE seq>${state.startSeq} AND op NOT IN ('save','file'))
    ) LIMIT 1`);
    if (remaining.length) refuse(dirty);
  }
  return state;
}

async function compareStart(input: Input, originals: SourceRow[]) {
  const old = new Map(originals.map((row) => [String(row.id), row]));
  const update = old.get(input.update);
  const withdraw = old.get(input.withdraw);
  if (!update) refuse('The --update document does not exist.');
  if (!withdraw) refuse('The --withdraw document does not exist.');
  if (!withdraw.is_public || typeof withdraw.share_token !== 'string' || !withdraw.share_token)
    refuse('The --withdraw document needs a live link.');
  const query = reader(input.target);
  // Page the D1 bodies so a large archive cannot truncate local Wrangler output.
  const pageSize = 8;
  const document = DocumentRowSchema.strip();
  for (let offset = 0; ; offset += pageSize) {
    const rows = await query(
      `SELECT * FROM documents ORDER BY id LIMIT ${pageSize} OFFSET ${offset}`
    );
    for (const raw of rows) {
      const doc = document.parse(raw);
      const held = old.get(doc.id);
      if (!held) refuse('Found an archive-only document missing on the old system.');
      if (documentDifferences(held, doc).length)
        refuse(
          `The ${doc.id === input.update ? '--update' : doc.id === input.withdraw ? '--withdraw' : 'archive'} document differs from the old system.`
        );
      old.delete(doc.id);
    }
    if (rows.length < pageSize) break;
  }
  if (old.size) refuse('A document from the old system is missing on the archive.');
  return { update, withdraw, token: withdraw.share_token };
}
type Start = Awaited<ReturnType<typeof compareStart>>;

async function prepare(input: Input, enter: (phase: string) => void) {
  enter('initial rehearsal archive journal state');
  const initial = await checkWindow(input);
  const check = async (rows: SourceRow[]) => {
    enter('rehearsal archive document comparison');
    const start = await compareStart(input, rows);
    enter('rehearsal archive door admission');
    await checkDoor(input);
    enter('final rehearsal archive journal state');
    const end = await checkWindow(input);
    if (end.windowId !== initial.windowId || end.lastSeq !== initial.lastSeq)
      refuse('Archive changed during the start checks.');
    return start;
  };
  if (input.database) {
    enter('old system document read');
    const source = await openSource(input.source);
    const start = await source
      .query('SELECT * FROM documents')
      .then(check)
      .finally(() => source.close());
    enter('old-side restore');
    return { start, copy: await restoreOldSide(input) };
  }
  // Starting Postgres on a snapshot would write to it. Check only a new private
  // copy, and discard that copy on refusal so the same --old can be retried.
  enter('old-side restore');
  const copy = await restoreOldSide(input);
  try {
    enter('old system document read');
    const start = await check(await copy.sql`SELECT * FROM documents`);
    return { start, copy };
  } catch (error) {
    await copy.close();
    rmSync(input.dir, { recursive: true });
    throw error;
  }
}

const documentId = z.object({ documentId: z.uuid() });
async function tool(client: Client, name: string, args: Record<string, unknown>) {
  const result = await ask(client, name, args);
  if (result.isError || !result.structuredContent) throw new Error('Tool refused');
  return result.structuredContent;
}

type Source = { title: string; url: string };
async function deliver(client: Client, title: string, sources: Source[]) {
  const deliveryId = randomUUID();
  const document = { title, content: `Survey notes for ${title}` };
  const bytes = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><title>${deliveryId}</title><rect x="40" y="20" width="60" height="100" fill="teal"/><rect x="140" y="60" width="60" height="60" fill="navy"/></svg>`
  );
  const answer = await tool(client, 'research_deliver', {
    deliveryId,
    localRunId: `no run - way back rehearsal ${deliveryId}`,
    document,
    sources,
    figures: [
      {
        filename: 'survey.svg',
        contentType: 'image/svg+xml',
        dataBase64: bytes.toString('base64'),
      },
    ],
  });
  const { documentId: id } = documentId
    .extend({ deliveryId: z.literal(deliveryId), status: z.literal('delivered') })
    .parse(answer);
  return { ...document, id, deliveryId, sources, bytes };
}
type Delivery = Awaited<ReturnType<typeof deliver>>;

// The delivery acknowledgement identifies the document, not the file. Read
// the committed join, including a reused file's real id, before reconciliation.
async function committed(input: Input, delivery: Delivery) {
  const rows = await reader(input.target)(`SELECT a.file_object_id,f.content_hash,f.byte_size
    FROM fulcrum_deliveries d JOIN document_assets a ON a.document_id=d.documentId
    JOIN file_objects f ON f.id=a.file_object_id
    WHERE d.deliveryId='${delivery.deliveryId}' AND d.documentId='${delivery.id}' AND d.status='delivered'`);
  const [row] = z
    .tuple([
      z.object({
        file_object_id: z.uuid(),
        content_hash: z.literal(sha256Hex(delivery.bytes)),
        byte_size: z.literal(delivery.bytes.length),
      }),
    ])
    .parse(rows);
  return { ...delivery, fileId: row.file_object_id };
}

function holoCommand(input: Input, ...args: string[]) {
  const env = { ...process.env };
  if ('persistTo' in input.target) env.HOLO_ARCHIVE_PERSIST_TO = input.target.persistTo;
  return { env, argv: [join(import.meta.dirname, '../../cli/holo.ts'), ...args, ...input.flags] };
}

function holo(input: Input, ...args: string[]) {
  const { env, argv } = holoCommand(input, ...args);
  return spawnSync(process.execPath, argv, {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

type Print = (line: string) => void;
type Announce = (recovery: string) => Promise<void>;
async function makeChanges(input: Input, start: Start, print: Print, announce: Announce) {
  const name = `way-back-${randomUUID()}`;
  const revoke = () => {
    try {
      return holo(input, 'clients', 'revoke', name).status === 0;
    } catch {
      return false;
    }
  };
  const recovery = `holo clients revoke ${name} ${input.flags.join(' ')}`;
  let change = 'key issue';
  let closed = false;
  // The CLI must have flushed the recovery command before issue can run.
  await announce(recovery);
  const interrupted = () => {
    if (!closed) revoke();
  };
  process.stdin.prependOnceListener('end', interrupted);
  try {
    const issued = holo(
      input,
      'clients',
      'issue',
      name,
      '--scopes',
      'archive:read,archive:write,share:manage,research:operate'
    );
    const secret = /^secret: (.+)$/m.exec(issued.stdout ?? '')?.[1];
    if (issued.status !== 0 || !secret) throw new Error();
    change = 'save at the archive door';
    const { client } = await openDoor(input.url, secret);
    try {
      const title = `Field notes ${name}`;
      const content = `New survey by ${name}`;
      const { documentId: id } = documentId.parse(
        await tool(client, 'store_document', { title, content })
      );
      const { shareToken } = z
        .object({
          documentId: z.literal(id),
          shareToken: z.string().min(1),
          isPublic: z.literal(true),
        })
        .parse(await tool(client, 'share_document', { documentId: id }));
      change = 'update';
      const updated = `${start.update.content ?? ''}\nRehearsal edit by ${name}`;
      z.object({ documentId: z.literal(input.update), updated: z.literal(true) }).parse(
        await tool(client, 'update_document', { documentId: input.update, content: updated })
      );
      change = 'figure file';
      const figure = await committed(input, await deliver(client, `Survey figure ${name}`, []));
      change = 'withdrawal';
      z.object({ documentId: z.literal(input.withdraw), isPublic: z.literal(false) }).parse(
        await tool(client, 'unshare_document', { documentId: input.withdraw })
      );
      change = 'delivered research document';
      const research = await committed(
        input,
        await deliver(client, `Research report ${name}`, [
          { title: 'Survey map', url: 'https://example.test/map' },
          { title: 'Survey counts', url: 'https://example.test/counts' },
        ])
      );
      change = 'key revocation';
      closed = revoke();
      if (!closed) throw new Error();
      print(
        `Saved, shared, updated, delivered a figure, withdrew the link, delivered research and revoked ${name}.`
      );
      return { name, secret, saved: { id, title, content, shareToken }, updated, figure, research };
    } finally {
      await client.close();
    }
  } catch {
    const advice =
      closed || revoke()
        ? ''
        : ` Could not confirm revocation. Once the archive accepts writes, run ${recovery}.`;
    throw new RehearsalError(`Failed during ${change}.${advice}`, MIGRATE_EXIT.notDone);
  } finally {
    process.stdin.removeListener('end', interrupted);
  }
}
type Changes = Awaited<ReturnType<typeof makeChanges>>;

const rollback = z.object({
  ok: z.boolean(),
  message: z.string(),
  steps: z.array(z.object({ name: z.string(), line: z.string(), details: z.array(z.string()) })),
});

// roll-back confirms the journal we opened. Show it once, at the point the
// rehearsal actually opened it, and use the runner's other five steps verbatim.
async function runReturn(input: Input, print: Print) {
  // Keep observing the CLI pipe during roll-back. If the CLI disappears,
  // stop this child so its own detached snapshot owner also observes EOF.
  const { env, argv } = holoCommand(input, 'migrate', 'roll-back', '--old', input.dir, '--json');
  const child = spawn(process.execPath, argv, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const stop = () => child.kill('SIGTERM');
  process.stdin.prependOnceListener('end', stop);
  let stdout = '',
    stderr = '';
  try {
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr += chunk;
    });
    await once(child, 'close');
  } finally {
    process.stdin.removeListener('end', stop);
  }
  const result = rollback.parse(JSON.parse(child.exitCode === 0 ? stdout : stderr));
  for (const step of result.steps.slice(1)) {
    print(step.line);
    for (const line of step.details) print(line);
  }
  if (child.exitCode !== 0 || !result.ok)
    throw new RehearsalError(result.message, MIGRATE_EXIT.notDone);
  if (
    result.steps.length !== WAY_BACK_STEPS.length ||
    WAY_BACK_STEPS.some((step, index) => result.steps[index]?.line !== stepLine(step))
  )
    throw new Error('Unexpected return steps');
}

type OldDoor = Awaited<ReturnType<typeof startOldDoor>>;
type Expected = { id: string; title: unknown; content: unknown };
type ExpectedDelivery = Omit<Changes['figure'], 'deliveryId'>;
type ExpectedChanges = Omit<Changes, 'figure' | 'research'> & {
  figure: ExpectedDelivery;
  research: ExpectedDelivery;
};
async function readDocument(client: Client, expected: Expected) {
  const row = await tool(client, 'get_document', { documentId: expected.id });
  if (
    row.documentId !== expected.id ||
    row.title !== expected.title ||
    row.content !== expected.content
  )
    throw new Error();
  return row;
}
async function readDelivery(copy: OldSide, door: OldDoor, client: Client, doc: ExpectedDelivery) {
  await readDocument(client, doc);
  const sources =
    await copy.sql`SELECT title,url FROM sources WHERE document_id=${doc.id} AND source_kind='web'`;
  if (
    sources.length !== doc.sources.length ||
    doc.sources.some(
      (source) => !sources.some((row) => row.url === source.url && row.title === source.title)
    )
  )
    throw new Error();
  const response = await fetch(`${door.origin}/api/documents/${doc.id}/assets/${doc.fileId}`, {
    headers: { authorization: `Bearer ${door.keys.rn}` },
  });
  if (!response.ok || !doc.bytes.equals(new Uint8Array(await response.arrayBuffer())))
    throw new Error();
}

export async function readBack(
  copy: OldSide,
  input: Pick<Input, 'update' | 'withdraw' | 'key'>,
  start: Start,
  changes: ExpectedChanges
) {
  const { name, secret, saved, updated, figure, research } = changes;
  const label = (title: unknown) =>
    safeLabel(String(title ?? '(untitled)'), copy.databaseUrl, [
      input.key,
      secret,
      saved.shareToken,
      start.token,
    ]);
  const door = await startOldDoor(copy, { keys: { web: secret } });
  let change = 'save';
  try {
    const endpoint = `${door.origin}/mcp`;
    const { client } = await openDoor(endpoint, door.keys.mcp);
    try {
      const article = (token: string) =>
        fetch(`${door.origin}/article/${encodeURIComponent(token)}`, {
          headers: { accept: 'application/json' },
        });
      const row = await readDocument(client, saved);
      if (row.isPublic !== true || row.shareToken !== saved.shareToken) throw new Error();
      const shared = await article(saved.shareToken);
      if (
        !shared.ok ||
        !z
          .object({ title: z.literal(saved.title), content: z.literal(saved.content) })
          .safeParse(await shared.json()).success
      )
        throw new Error();
      change = 'update';
      await readDocument(client, { id: input.update, title: start.update.title, content: updated });
      change = 'figure file';
      await readDelivery(copy, door, client, figure);
      change = 'withdrawal';
      const withdrawn = await readDocument(client, {
        id: input.withdraw,
        title: start.withdraw.title,
        content: start.withdraw.content,
      });
      if (
        withdrawn.isPublic !== false ||
        withdrawn.shareToken !== null ||
        (await article(start.token)).status !== 404
      )
        throw new Error();
      change = 'delivered research document';
      await readDelivery(copy, door, client, research);
      change = 'key revocation';
      // An unknown bearer also gets 401. Give the door this web key and
      // require its explicit revocation verdict for that exact bearer.
      const refused = await fetch(endpoint, {
        method: 'POST',
        headers: { authorization: `Bearer ${secret}` },
      });
      if (
        refused.status !== 401 ||
        !z.object({ code: z.literal('KEY_REVOKED') }).safeParse(await refused.json()).success
      )
        throw new Error();
      return [
        `save — ${saved.title}`,
        `update — ${label(start.update.title)}`,
        `figure file — ${figure.title} (${figure.fileId})`,
        `withdrawal — ${label(start.withdraw.title)}`,
        `delivered research document — ${research.title} (${research.sources.length} sources, figure ${research.fileId})`,
        `key revocation — ${name} (KEY_REVOKED)`,
      ];
    } finally {
      await client.close();
    }
  } catch {
    throw new RehearsalError(
      `Missing or incorrect ${change} on the old system.`,
      MIGRATE_EXIT.notDone
    );
  } finally {
    await door.stop();
  }
}

async function openWindow(input: Input, copy: OldSide) {
  try {
    const state = await startJournal(input.target, { replace: input.replace });
    if (!state.windowId || state.startSeq !== state.lastSeq) throw new Error();
    await setServingSide(copy, 'archive', state.windowId);
    return state.windowId;
  } finally {
    await copy.close();
  }
}

async function execute(argv: readonly string[], print: Print, announce: Announce) {
  let input: Input;
  try {
    input = options(argv);
  } catch (error) {
    return {
      code: MIGRATE_EXIT.refused,
      message: error instanceof RehearsalError ? error.message : usage,
    };
  }
  let prepared: Awaited<ReturnType<typeof prepare>>;
  let phase = 'start checks';
  function enter(name: string) {
    phase = name;
    send({ phase });
  }
  try {
    prepared = await prepare(input, enter);
  } catch (error) {
    if (error instanceof RehearsalError) return { code: error.exitCode, message: error.message };
    if (error instanceof MigrateError && error.exitCode === MIGRATE_EXIT.refused)
      return {
        code: MIGRATE_EXIT.refused,
        message: 'Check the snapshot, blob directory and new --old path.',
      };
    return {
      code: MIGRATE_EXIT.couldNotCheck,
      message: `Could not check the ${phase}.`,
    };
  }
  const { copy, start } = prepared;
  try {
    enter('journal');
    const windowId = await openWindow(input, copy);
    print(stepLine(WAY_BACK_STEPS[0]));
    enter('archive changes');
    const changes = await makeChanges(input, start, print, announce);
    enter('roll-back');
    await runReturn(input, print);
    enter('old system read-back');
    const returned = await openOldSide(input.dir);
    try {
      const side = await readServingSide(returned);
      if (side.side !== 'old-system' || side.windowId !== windowId) throw new Error();
      const checks = await readBack(returned, input, start, changes);
      const deliveries = [changes.figure, changes.research].map(
        ({ deliveryId }) => `delivery ${deliveryId} counted, not returned`
      );
      return {
        code: MIGRATE_EXIT.ok,
        message: 'The old system is the truth again.',
        checks,
        deliveries,
      };
    } finally {
      await returned.close();
    }
  } catch (error) {
    return {
      code: MIGRATE_EXIT.notDone,
      message: error instanceof RehearsalError ? error.message : `Failed during ${phase}.`,
    };
  }
}

// The owner sends only operator-safe progress and its verdict. Its diagnostics
// (including snapshot setup notices) never mix with the CLI's JSON output.
const verdict = z.object({
  code: z.number(),
  message: z.string(),
  checks: z.array(z.string()).optional(),
  deliveries: z.array(z.string()).optional(),
});
const event = z.union([
  z.object({ phase: z.string() }),
  z.object({ line: z.string() }),
  z.object({ recovery: z.string() }),
  z.object({ result: verdict }),
]);

function send(value: z.infer<typeof event>) {
  writeSync(1, `${JSON.stringify(value)}\n`);
}

export async function runRehearseWayBack(argv: readonly string[], json: boolean) {
  const steps: (typeof WAY_BACK_STEPS)[number][] = [];
  let phase = 'start checks';
  let recovery = '';
  let report: z.infer<typeof verdict> | undefined;
  // One writer, owned by the CLI. No source URL or credential is passed in
  // the owner's argv. Keep this pipe open from before restore until read-back.
  const owner = spawn(process.execPath, [import.meta.filename], {
    detached: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const closed = once(owner, 'close');
  owner.stdin.on('error', () => owner.stdin.destroy());
  const lines = createInterface({ input: owner.stdout });
  owner.stdin.write(`${JSON.stringify(argv)}\n`);
  try {
    for await (const line of lines) {
      const item = event.parse(JSON.parse(line));
      if ('result' in item) report = item.result;
      else if ('phase' in item) {
        phase = item.phase;
        recovery = '';
      } else if ('recovery' in item) {
        recovery = item.recovery;
        writeSync(json ? 2 : 1, `If interrupted before revocation, run ${recovery}\n`);
        owner.stdin.write('ready\n');
      } else {
        if (!json) process.stdout.write(`${item.line}\n`);
        const step = WAY_BACK_STEPS.find((s) => stepLine(s) === item.line);
        if (step) steps.push(step);
      }
    }
    const [status] = await closed;
    if (status !== report?.code) report = undefined;
  } catch {
    owner.stdin.destroy();
    await closed.catch(() => {});
    report = undefined;
  }
  const {
    code,
    message,
    checks = [],
    deliveries = [],
  } = report ?? {
    code: MIGRATE_EXIT.notDone,
    message: `Interrupted during ${phase}.${recovery ? ` Run ${recovery}.` : ''}`,
  };
  const ok = code === MIGRATE_EXIT.ok;
  const text = json
    ? JSON.stringify({ ok, message, steps, checks, deliveries })
    : [...deliveries, ...checks.map((line) => `came back: ${line}`), message].join('\n');
  const stream = ok ? process.stdout : process.stderr;
  return new Promise<number>((resolve) =>
    stream.write(`${text}\n`, (error) => resolve(error ? MIGRATE_EXIT.couldNotCheck : code))
  );
}

if (import.meta.main) {
  // Even a terminal hangup or SIGKILL to the CLI group leaves this owner
  // alive to observe EOF and run startCluster's synchronous exit hook.
  process.stdin.once('end', () => process.exit(MIGRATE_EXIT.notDone));
  const requests = createInterface({ input: process.stdin });
  const [line] = await once(requests, 'line');
  const args = z.array(z.string()).parse(JSON.parse(line));
  const result = await execute(
    args,
    (line) => send({ line }),
    async (recovery) => {
      send({ recovery });
      const [ack] = await once(requests, 'line');
      if (ack !== 'ready') throw new Error('Recovery command not acknowledged');
    }
  );
  send({ result });
  process.exit(result.code);
}
