/**
 * MON-003 — the page probe.
 *
 * One job: open the canary page the way a reader does, and say which of the five
 * things happened. Nothing here knows about D1, about a title or about an
 * incident: it answers a question and hands the answer on.
 *
 * The three decisions that carry the module:
 *
 * 1. **The status is not the answer.** A page that answers HTTP 200 with an
 *    error page, a stale deploy's 404 document or an Access interstitial is up
 *    and is not the page. Only a 200 whose body carries `CANARY_MARKER` is `ok`;
 *    a 200 without it is `wrong_content`. Judging by status alone is the exact
 *    failure this watch exists to catch (FLOW-ARCH05-wrong-content-alert).
 * 2. **The probe is the reader's request.** A plain `GET` of `CANARY_URL`,
 *    `redirect: 'manual'` (a redirect is not the page, and following one would
 *    land on a login page and read as content), no cache-busting header, no
 *    cache bypass — so what the probe sees is what a reader at a cache edge sees.
 *    A five second abort is the whole budget: a probe that hangs is a probe that
 *    stopped watching.
 * 3. **A probe never throws and never leaks.** Every failure becomes one
 *    `ProbeResult`, so exactly one `probe_results` row is written per probe —
 *    including a probe that itself failed. The detail is scrubbed of the probed
 *    address before it leaves, because a detail is stored in D1 and quoted in an
 *    alert, and the canary address is a secret.
 */

/** The two things the monitor watches. `probe_results.target` carries one of these. */
export type TargetId = 'pages' | 'door';

/**
 * The five results a probe can produce.
 *
 * `unconfigured` is not a failure: it is the honest answer for a target whose
 * address or key the deploy did not install. It writes a row and raises nothing,
 * so a half-configured monitor cannot page the operator about its own setup.
 */
export type ProbeClass = 'ok' | 'down' | 'wrong_content' | 'door' | 'unconfigured';

/** One probe's answer, and the row it becomes. */
export interface ProbeResult {
  /** Which target was probed. */
  readonly target: TargetId;
  /** What the probe saw. */
  readonly class: ProbeClass;
  /** The HTTP status the target answered, or null when it answered nothing. */
  readonly httpStatus: number | null;
  /** One scrubbed line an alert can quote, or null. */
  readonly detail: string | null;
  /** When the probe finished, as epoch milliseconds. */
  readonly at: number;
}

/** The only vars the page probe reads. */
export interface PagesProbeEnv {
  /** The canary page's address. A Worker secret, never a var. */
  readonly CANARY_URL?: string;
  /** The marker a serving page carries. A var: `holocron-canary-serving`. */
  readonly CANARY_MARKER?: string;
}

/** One probe's whole budget. */
const PROBE_TIMEOUT_MS = 5_000;

/** How much of a page body is read before the marker check gives up on it. */
const BODY_READ_LIMIT_BYTES = 64 * 1024;

/** The marker the canary carries when this build of the reader wrote the page. */
const DEFAULT_MARKER = 'holocron-canary-serving';

/** A detail is stored and quoted, so it is cut here. */
const DETAIL_LIMIT = 200;

/**
 * Probes the canary page and resolves exactly one result. Never rejects.
 *
 * `now` is injected so the caller owns the clock: one probe minute stamps every
 * row it writes from the same reading instead of re-reading the clock per row.
 */
export async function probePages(
  env: PagesProbeEnv,
  now: () => number = Date.now
): Promise<ProbeResult> {
  const url = speakable(env.CANARY_URL);
  if (url === null) {
    // A missing address is a setup gap, not an outage: record it, alert nothing.
    return result(now, 'unconfigured', null, 'CANARY_URL is not installed');
  }

  const marker = speakable(env.CANARY_MARKER) ?? DEFAULT_MARKER;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      // A redirect is not the page. Following one lands on whatever the edge
      // points at — typically an Access login page that would then be read as
      // "the page", which is how a redirect hides a broken reader.
      redirect: 'manual',
      // The reader's own request: no cache-busting query, no cache bypass.
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
  } catch (error) {
    return result(now, 'down', null, `no answer: ${reasonOf(error, url, PROBE_TIMEOUT_MS)}`);
  }

  if (response.status !== 200) {
    // 3xx (manual redirect), 4xx, 5xx: the page is not serving. The status is
    // kept because it is what the operator needs to read first.
    await discard(response);
    return result(now, 'down', response.status, `HTTP ${response.status}`);
  }

  let body: string;
  try {
    body = await readBounded(response);
  } catch (error) {
    // A 200 whose body cannot be read has not served the page.
    await discard(response);
    return result(now, 'down', 200, `body unreadable: ${reasonOf(error, url, PROBE_TIMEOUT_MS)}`);
  }

  return body.includes(marker)
    ? result(now, 'ok', 200, 'marker present')
    : // The page is up and is not the page: the case a status check cannot see.
      result(now, 'wrong_content', 200, 'HTTP 200 without the marker');
}

/** Builds one result, with the class and target already decided. */
function result(
  now: () => number,
  probeClass: ProbeClass,
  httpStatus: number | null,
  detail: string
): ProbeResult {
  return {
    target: 'pages',
    class: probeClass,
    httpStatus,
    detail: seal(detail),
    at: now(),
  };
}

/**
 * Reads at most `BODY_READ_LIMIT_BYTES` of a 200 body.
 *
 * The cap is memory, not politeness: 128 MB is the whole isolate, and a page
 * that answers 200 with a gigabyte of bytes must not be able to stop the watch
 * that is watching it. The rest of the stream is cancelled, so no socket is left
 * open behind the probe.
 */
async function readBounded(response: Response): Promise<string> {
  const body = response.body;
  if (body === null) return '';

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const value = chunk.value;
      if (value === undefined) continue;
      const room = BODY_READ_LIMIT_BYTES - total;
      if (room <= 0) break;
      const slice = value.byteLength > room ? value.subarray(0, room) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= BODY_READ_LIMIT_BYTES) break;
    }
  } finally {
    // Cancel, never just abandon: an unread stream keeps the connection alive.
    await reader.cancel().catch(() => undefined);
  }

  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

/** Releases a response body the probe decided not to read. */
async function discard(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Already consumed or already closed: nothing to release.
  }
}

/**
 * A thrown value as one harmless phrase.
 *
 * The address is scrubbed out of whatever the runtime said, because a fetch
 * failure names the endpoint it failed on in some runtimes and that endpoint is
 * a Worker secret. A timeout is named by its own classification rather than by
 * a message, so it reads the same in workerd and in Node.
 */
export function reasonOf(error: unknown, address?: string, timeoutMs?: number): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') {
    return timeoutMs === undefined ? 'timeout' : `timeout after ${timeoutMs} ms`;
  }
  const message = error instanceof Error ? error.message : String(error);
  const flat = message === '' ? 'no answer' : message;
  return scrubAddresses(flat, address);
}

/**
 * Removes every address from a line of text.
 *
 * Two passes, because a message may carry either shape: the exact address the
 * caller knows about, and any URL the runtime printed of its own accord. What
 * survives is the part that helps — `connect ECONNREFUSED` — and never a host.
 */
export function scrubAddresses(text: string, address?: string): string {
  let scrubbed = text;
  if (address !== undefined && address !== '') {
    scrubbed = scrubbed.split(address).join('[target]');
    const host = hostOf(address);
    if (host !== null) scrubbed = scrubbed.split(host).join('[target]');
  }
  return scrubbed.replace(/https?:\/\/\S+/g, '[target]');
}

/** A URL's host, or null when it is not a URL. Never throws. */
export function hostOf(address: string | undefined): string | null {
  if (address === undefined || address === '') return null;
  try {
    return new URL(address).host;
  } catch {
    return null;
  }
}

/** One flattened, cut line: a detail is a single line in a row and in an alert. */
function seal(detail: string): string {
  const flattened = detail.replace(/\s+/g, ' ').trim();
  return flattened.length > DETAIL_LIMIT ? flattened.slice(0, DETAIL_LIMIT) : flattened;
}

/** A trimmed string, or null when the value is absent or blank. */
export function speakable(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
