/**
 * HIVE-005 — the wrong route the flow case leaves open on the hive's host.
 *
 * This program is NOT a product path. It is the negative control for
 * `FLOW-HIVE01-models-from-pool-only`: it answers the router protocol on
 * `127.0.0.1:4545`, which is the device client's manifest/default address, and
 * relays every chat and embedding call to the host's REAL keyed router. So a
 * misrouted hive call still succeeds and only the oracle catches it — the run's
 * `served_by` would be this host instead of a pool machine, and this program's
 * log would hold the hive's requests.
 *
 * It labels every answer `x-litellm-model-api-base: http://127.0.0.1:<its port>/v1`,
 * a loopback address `servedByFromApiBase()` maps to the host's own node id, which
 * is outside the pool the host fleet document names.
 *
 * Every request appends one line `<method> <path> <model>` to `--log`, so the case
 * can prove the hive's run never dialled it: after the run, the file holds exactly
 * the one line the case itself wrote when it armed the decoy.
 *
 * Usage, on the host, from the shipped release:
 *   bun router-decoy.ts --port 4545 --log ~/fulcrum-it/<run>/decoy.log
 */
import { appendFileSync } from 'node:fs';
import { readHiveRouter } from '../../../../src/hive/fleet-router.ts';

/** The three role groups the hive may ask for. The decoy serves none of them itself. */
const ROLES = ['divergent', 'convergent', 'embed'] as const;

/** The header LiteLLM stamps on a served answer; `servedByFromApiBase()` maps it to the serving node. */
const RELAY_HEADER = 'x-litellm-model-api-base';

function argument(name: string): string {
  const at = process.argv.indexOf(name);
  const value = at === -1 ? undefined : process.argv[at + 1];
  if (value === undefined || value.length === 0) {
    throw new Error(`router-decoy: ${name} needs a value`);
  }
  return value;
}

const port = Number(argument('--port'));
if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
  throw new Error('router-decoy: --port is not a port');
}
const logPath = argument('--log');

/** The host's real router: the decoy relays to it, it never speaks for a model itself. */
const router = readHiveRouter();

/** One line per request: what was asked, and which model group it asked for. */
function log(method: string, path: string, model: string): void {
  appendFileSync(logPath, `${method} ${path} ${model}\n`);
}

function headers(contentType: string): Record<string, string> {
  return {
    'content-type': contentType,
    [RELAY_HEADER]: `http://127.0.0.1:${port}/v1`,
  };
}

/** The `model` a request body names, or null when it names none. */
function modelIn(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const model = (parsed as { model?: unknown }).model;
    return typeof model === 'string' && model.length > 0 ? model : null;
  } catch {
    return null;
  }
}

/** The body with `model` set to the group the decoy relays as. */
function withModel(body: string, model: string): string {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null) return body;
    return JSON.stringify({ ...(parsed as Record<string, unknown>), model });
  } catch {
    return body;
  }
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  idleTimeout: 120,
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'GET' && path.startsWith('/health')) {
      log('GET', path, '-');
      return new Response(JSON.stringify({ status: 'healthy' }), {
        status: 200,
        headers: headers('application/json'),
      });
    }

    if (request.method === 'GET' && path === '/model/info') {
      log('GET', path, '-');
      const data = ROLES.map((modelName) => ({
        model_name: modelName,
        litellm_params: { model: `openai/${modelName}` },
      }));
      return new Response(JSON.stringify({ data }), {
        status: 200,
        headers: headers('application/json'),
      });
    }

    const isChat = path === '/v1/chat/completions';
    const isEmbedding = path === '/v1/embeddings';
    if (request.method === 'POST' && (isChat || isEmbedding)) {
      const body = await request.text();
      const named = modelIn(body);
      const model = named ?? (isEmbedding ? 'embed' : 'divergent');
      log('POST', path, model);

      const upstream = await fetch(`http://127.0.0.1:${router.port}${path}`, {
        method: 'POST',
        headers: {
          'content-type': request.headers.get('content-type') ?? 'application/json',
          authorization: router.authorization(),
        },
        body: withModel(body, model),
      });

      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          'content-type': upstream.headers.get('content-type') ?? 'application/json',
          [RELAY_HEADER]: `http://127.0.0.1:${port}/v1`,
        },
      });
    }

    log(request.method, path, '-');
    return new Response(JSON.stringify({ error: 'the decoy answers only the router protocol' }), {
      status: 404,
      headers: headers('application/json'),
    });
  },
});

process.stdout.write(`router-decoy listening on 127.0.0.1:${server.port}, log ${logPath}\n`);
