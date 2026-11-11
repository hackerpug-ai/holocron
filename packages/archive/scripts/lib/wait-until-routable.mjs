/**
 * Waiting for an address this run just published to be routed at the edge.
 *
 * `wrangler versions upload` returns as soon as the account holds the version;
 * the Version Preview hostname is not routed at the edge for the first few
 * seconds, and the edge answers its own error page until it is. Judging that
 * page as the door's verdict refused healthy candidates and rolled back good
 * versions, so the wait lives here, bounded and logged, and the promotion
 * script asks it rather than owning it.
 */
import http from 'node:http';
import https from 'node:https';

/**
 * How long an address this run just published may take to become routable.
 *
 * `wrangler versions upload` returns as soon as the account holds the version;
 * the Version Preview hostname is not routed at the edge for the first few
 * seconds. Waiting is the difference between judging the candidate and judging
 * Cloudflare's error page.
 */
const ROUTABLE_BUDGET_MS = 60_000;
/** How often a not-yet-routable address is asked again. */
const ROUTABLE_POLL_MS = 1_000;
/**
 * How many routable answers in a row make an address settled rather than merely
 * seen. The route lands per edge, so one good answer says nothing about the edge
 * the check will reach a second later.
 */
const ROUTABLE_STABLE_POLLS = 5;
/** One routability probe: a keyless request, so a stall is bounded like a door check. */
const ROUTABLE_PROBE_TIMEOUT_MS = 10_000;

/** The keyless `initialize` one routability probe POSTs: a door answers it 401. */
const ROUTABLE_PROBE_REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'promote-archive-routable-probe', version: '1.0.0' },
  },
};

/**
 * A wait between two polls, imported by the caller for its own waits too, so one
 * spelling of "sleep" exists.
 */
export function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Cloudflare's own error page in a response body, when that body is the edge's
 * page rather than the door's answer.
 *
 * 1042 is `workers_dev_script_not_found` — "no Workers script was found for
 * this host" — and 1104 is the same "no such Worker" refusal on a route. Both
 * mean the name was published a moment ago and the edge does not know it yet.
 * Enumerating the codes is what made a healthy candidate fail its own check
 * once (1042 on a Version Preview URL, and the `/mcp/mcp` 404 before it), so the
 * test is structural: a body carrying Cloudflare's `error_code`, `error_name`
 * or `Error 1xxx: Cloudflare Error` markers is the edge's page, whichever code
 * this week's edge picks. A door never answers one of those — it answers
 * JSON-RPC or an event stream — so a new transient code can no longer end the
 * wait as a verdict.
 *
 * Three codes do not mean "not routed yet": 1019 `compute_error`, 1101
 * `worker_exception` and 1102 `resource_limit_exceeded` are the Worker itself
 * running and failing. That is the candidate's own answer, so the wait ends at
 * once and the check judges it.
 */
const WORKER_RAN_AND_FAILED = new Set(['1019', '1101', '1102']);

function routeErrorCode(body) {
  const code = /"error_code"\s*:\s*"?(\d{4})"?/u.exec(body)?.[1];
  if (code !== undefined) return WORKER_RAN_AND_FAILED.has(code) ? undefined : code;

  const name = /"error_name"\s*:\s*"([a-z0-9_]+)"/u.exec(body)?.[1];
  if (name !== undefined) return name;

  const titled = /Error (\d{4}): Cloudflare Error/u.exec(body)?.[1];
  if (titled !== undefined) return WORKER_RAN_AND_FAILED.has(titled) ? undefined : titled;

  if (/"cloudflare_error"\s*:\s*true/u.test(body)) return 'cloudflare_error';
  return undefined;
}

/**
 * One routability probe on its own connection.
 *
 * `fetch` pools sockets, so a streak of answers from one pooled connection says
 * nothing about the edge the check will reach a second later. Each probe opens
 * its own connection and asks the server to close it (`connection: close`), so
 * the streak counts distinct connections.
 */
function probeOnce(url) {
  const target = new URL(url);
  const payload = JSON.stringify(ROUTABLE_PROBE_REQUEST);
  const options = {
    method: 'POST',
    // A fresh connection per probe: `agent: false` keeps no socket to reuse.
    agent: false,
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      connection: 'close',
      'content-length': Buffer.byteLength(payload),
    },
    timeout: ROUTABLE_PROBE_TIMEOUT_MS,
  };

  return new Promise((resolve, reject) => {
    const onResponse = (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, body });
      });
    };
    const request =
      target.protocol === 'https:'
        ? https.request(target, options, onResponse)
        : http.request(target, options, onResponse);
    request.on('timeout', () => {
      request.destroy(new Error(`no answer within ${ROUTABLE_PROBE_TIMEOUT_MS} ms`));
    });
    request.on('error', reject);
    request.end(payload);
  });
}

/**
 * Waits until `address` answers something that is not Cloudflare's own error page.
 *
 * A version uploaded a second ago is not routable on its Version Preview
 * hostname for the first few seconds: the edge answers its own 404 error page,
 * not the door. The candidate check reads that window as `default deny: FAIL …
 * got HTTP 404` and `catalog: FAIL … Error 1042`, so a perfectly good candidate
 * was reported as `candidate door: FAIL` and never promoted — the same
 * false-refusal class as the `/mcp/mcp` defect. So the not-yet-routable answer
 * is a wait, bounded and logged, and never a verdict of its own.
 *
 * Only Cloudflare's own error page is waited for. Any other answer — a 401, a
 * 500, a tool list — ends the wait at once and is judged by the check exactly
 * as before, and an address that never becomes routable is still handed to the
 * check, so a candidate that is genuinely dead or broken is still refused.
 *
 * Each probe is its own connection, so the streak counts distinct connections
 * rather than one pooled socket: a pooled socket proves one edge knows the
 * address, which is exactly what the check cannot rely on.
 */
export async function waitUntilRoutable(address, label) {
  const started = Date.now();
  let attempts = 0;
  let streak = 0;
  let last = 'no answer';

  while (Date.now() - started < ROUTABLE_BUDGET_MS) {
    attempts += 1;
    let answer;
    try {
      answer = await probeOnce(`${address}/mcp`);
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      streak = 0;
      await sleep(ROUTABLE_POLL_MS);
      continue;
    }

    const code = routeErrorCode(answer.body);
    last = code === undefined ? `HTTP ${answer.status}` : `HTTP ${answer.status} error ${code}`;
    streak = code === undefined ? streak + 1 : 0;
    if (streak >= ROUTABLE_STABLE_POLLS) {
      console.log(
        `${label}: routable after ${String(Date.now() - started)} ms (${String(attempts)} poll(s), ${String(streak)} in a row on distinct connections, ${last})`
      );
      return;
    }
    await sleep(ROUTABLE_POLL_MS);
  }

  console.log(
    `${label}: still not routable after ${String(ROUTABLE_BUDGET_MS)} ms (${String(attempts)} poll(s), longest streak ${String(streak)}, ${last}); the check judges it`
  );
}
