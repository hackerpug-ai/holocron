/**
 * MON-002 — the throwaway alert sink.
 *
 * Every later monitor flow has to answer "did the monitor alert, and did it
 * alert about the right thing?". Production has no place to ask that: the real
 * alert webhook is somebody else's inbox, and a test that watched the inbox
 * would be testing the inbox. So this Worker is the webhook a run points the
 * monitor at (`ALERT_WEBHOOK_URL`), and it answers the only question that
 * matters — what exactly was POSTed, in what order, and whether each POST was
 * accepted.
 *
 * What it records, per POST:
 *
 * - the `Title` header the monitor sends (`holocron: PAGES` for a page alert),
 * - the body, byte for byte as received,
 * - the arrival time, read in this Worker at request time,
 * - the outcome: `accepted` (200) or `refused` (500).
 *
 * The records live in a Durable Object with SQLite storage. A Worker cannot
 * hold them in memory — an isolate is reused for other requests, evicted
 * without notice and replicated per colo, so an in-memory list would answer a
 * different set of messages depending on which colo the read reached. One
 * Durable Object instance is the run's single ledger, and it is also what makes
 * the "refuse the next POST" flag atomic with the record: the DO serializes the
 * read of the flag, the clear and the insert into one step, so arming the
 * refusal and posting cannot interleave.
 *
 * Two control routes, both for the run that owns the name (`hm-e2e-<run>-sink`):
 *
 * - `POST /__refuse-next` arms the flag, so the very next alert POST answers
 *   HTTP 500 and is still recorded — that is how a flow proves the monitor
 *   retries or reports a failed delivery instead of losing it.
 * - `GET /messages` returns the ledger.
 *
 * The sink never invents a message. `GET /messages` returns what was POSTed;
 * with nothing POSTed it returns an empty list.
 */

/** The part of a SQLite cursor this Worker needs. */
type SqlCursor = { toArray(): Record<string, unknown>[] };

/** The SQLite surface a Durable Object with `new_sqlite_classes` provides. */
type SqlStorage = {
  exec(query: string, ...bindings: (string | number | null)[]): SqlCursor;
};

/** The part of `DurableObjectState` this Durable Object reads. */
type DurableObjectStateLike = { storage: { sql: SqlStorage } };

/** The part of a Durable Object stub this Worker calls. */
type DurableObjectStubLike = { fetch(request: Request): Promise<Response> };

/** The part of `DurableObjectNamespace` this Worker calls. */
type DurableObjectNamespaceLike = {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
};

export interface SinkEnv {
  /** The Durable Object holding the ledger. */
  readonly SINK?: DurableObjectNamespaceLike;
}

/** One POSTed message, as the Worker hands it to the ledger. */
interface SinkRecord {
  readonly title: string;
  readonly body: string;
  readonly arrivedAt: string;
}

/** The two outcomes a recorded POST can have. */
const ACCEPTED = 'accepted';
const REFUSED = 'refused';

/**
 * The run's ledger. One instance (`idFromName('sink')`): the flag and the
 * message rows must be read and written in the same serialized step.
 */
export class SinkRecords {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectStateLike) {
    this.sql = ctx.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS messages (' +
        'id INTEGER PRIMARY KEY AUTOINCREMENT, ' +
        'title TEXT NOT NULL, ' +
        'body TEXT NOT NULL, ' +
        'arrived_at TEXT NOT NULL, ' +
        'outcome TEXT NOT NULL)'
    );
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS sink_control (' +
        'id INTEGER PRIMARY KEY CHECK (id = 1), ' +
        'refuse_next INTEGER NOT NULL)'
    );
    this.sql.exec('INSERT OR IGNORE INTO sink_control (id, refuse_next) VALUES (1, 0)');
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/record' && request.method === 'POST') {
      const record = (await request.json()) as Partial<SinkRecord>;
      return this.record({
        title: typeof record.title === 'string' ? record.title : '',
        body: typeof record.body === 'string' ? record.body : '',
        arrivedAt: typeof record.arrivedAt === 'string' ? record.arrivedAt : '',
      });
    }
    if (url.pathname === '/refuse-next' && request.method === 'POST') {
      this.sql.exec('UPDATE sink_control SET refuse_next = 1 WHERE id = 1');
      return Response.json({ refuseNext: true });
    }
    if (url.pathname === '/messages' && request.method === 'GET') {
      const messages = this.sql
        .exec(
          'SELECT id, title, body, arrived_at AS arrivedAt, outcome FROM messages ORDER BY id ASC'
        )
        .toArray();
      return Response.json({ messages });
    }
    return new Response('not found', { status: 404 });
  }

  /**
   * Records one POST and answers with the status it earned. Reading the flag,
   * clearing it and inserting the row are three statements on one serialized
   * Durable Object, so a POST sees either the armed flag or a flag another POST
   * already consumed — never half of each.
   */
  private record(record: SinkRecord): Response {
    const control = this.sql.exec('SELECT refuse_next FROM sink_control WHERE id = 1').toArray()[0];
    const refused = Number(control?.refuse_next ?? 0) === 1;
    if (refused) {
      this.sql.exec('UPDATE sink_control SET refuse_next = 0 WHERE id = 1');
    }
    const outcome = refused ? REFUSED : ACCEPTED;
    this.sql.exec(
      'INSERT INTO messages (title, body, arrived_at, outcome) VALUES (?, ?, ?, ?)',
      record.title,
      record.body,
      record.arrivedAt,
      outcome
    );
    const inserted = this.sql.exec('SELECT last_insert_rowid() AS id').toArray()[0];
    const id = Number(inserted?.id ?? 0);
    return Response.json({ id, outcome }, { status: refused ? 500 : 200 });
  }
}

export default {
  async fetch(request: Request, env: SinkEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/' && request.method === 'POST') {
      const body = await request.text();
      const recorded = await ledger(env).fetch(
        new Request('https://sink.internal/record', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            title: request.headers.get('title') ?? '',
            body,
            arrivedAt: new Date().toISOString(),
          }),
        })
      );
      return new Response(await recorded.text(), {
        status: recorded.status,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.pathname === '/messages' && request.method === 'GET') {
      const listed = await ledger(env).fetch(new Request('https://sink.internal/messages'));
      return new Response(await listed.text(), {
        status: listed.status,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.pathname === '/__refuse-next' && request.method === 'POST') {
      const armed = await ledger(env).fetch(
        new Request('https://sink.internal/refuse-next', { method: 'POST' })
      );
      return new Response(await armed.text(), {
        status: armed.status,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('not found', { status: 404 });
  },
};

function ledger(env: SinkEnv): DurableObjectStubLike {
  const namespace = env.SINK;
  if (namespace === undefined) {
    throw new Error('the sink Worker is deployed without its SINK binding');
  }
  return namespace.get(namespace.idFromName('sink'));
}
