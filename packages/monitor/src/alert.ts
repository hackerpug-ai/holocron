/**
 * MON-003 — the titles and the message.
 *
 * The operator's question at 3am is "which thing broke?". One title per failure
 * class is the whole answer to it: `holocron: PAGES` for a page that stopped
 * answering, `holocron: WRONG CONTENT` for a page that answers 200 with the
 * wrong document, `holocron: DOOR` for the archive door, `holocron: RECOVERED`
 * when a broken target answers again. A table where two classes share a title
 * makes two different outages read as one, so the table is data and the lookup
 * refuses a class it does not know rather than inventing a title.
 *
 * The transport is ntfy-compatible on purpose: a POST to one address with a
 * `Title` header and a text body. The owner's receiver is a free ntfy topic
 * (question 1), and if that ever changes, only this file changes — the incident
 * rule above it and the probes beside it know nothing about HTTP.
 *
 * What a message may never carry: the webhook address, the canary address or a
 * door key. A body names the probed HOST (the operator needs to know which page)
 * and the failure; it never names a path, a query, a token or a key.
 */
import { FAILURE_CLASSES, type ProbeClass, type TargetId } from './probe';

/** The classes that get their own title. `unconfigured` deliberately has none. */
export type AlertClass = 'down' | 'wrong_content' | 'door' | 'recovered';

/**
 * The title table, read as data.
 *
 * Four classes, four different strings, one per line an operator can filter on.
 * `down` is the pages message because a page that stops serving is the outage
 * the operator named first; `door` has its own because an MCP-only failure must
 * never be read as "the pages are down".
 */
export const TITLES: Readonly<Record<AlertClass, string>> = {
  down: 'holocron: PAGES',
  wrong_content: 'holocron: WRONG CONTENT',
  door: 'holocron: DOOR',
  recovered: 'holocron: RECOVERED',
};

/** The lookup the incident rule calls: one title per class, or a loud refusal. */
export function titleFor(alertClass: ProbeClass | AlertClass | string): string {
  const title = TITLES[alertClass as AlertClass];
  if (typeof title !== 'string' || title === '') {
    throw new Error(`the monitor has no title for the alert class ${alertClass}`);
  }
  return title;
}

/** Which class a failing target raises. `recovered` is never a probe's class. */
export function alertClassFor(probeClass: ProbeClass): AlertClass | null {
  // Membership in `probe.ts`'s one failed set, not a second copy of it: a class
  // added there raises an alert here without this lookup being edited.
  return FAILURE_CLASSES.find((failureClass) => failureClass === probeClass) ?? null;
}

/** One message, ready to POST. */
export interface AlertMessage {
  readonly title: string;
  readonly body: string;
}

/** The parts of a failure the body is built from. */
export interface FailureFacts {
  readonly target: TargetId;
  /** The probed host. Named, because the operator needs to know which page. */
  readonly host: string;
  readonly alertClass: AlertClass;
  /** The HTTP status seen, or null when the target answered nothing. */
  readonly status: number | null;
  /** When the run of failures began, in epoch milliseconds. */
  readonly firstFailureAt: number;
  /** The scrubbed detail of the probe that was announced. */
  readonly detail: string | null;
}

/** The parts of a recovery the body is built from. */
export interface RecoveryFacts {
  readonly target: TargetId;
  readonly host: string;
  /** When the incident opened, in epoch milliseconds. */
  readonly firstFailureAt: number;
  /** When the target was seen answering again, in epoch milliseconds. */
  readonly recoveredAt: number;
}

/**
 * What the watch is and how often it looks, in the body itself: a message that
 * arrives at 3am should explain the sentence it is standing in for.
 */
const CLOSING_LINE =
  'The monitor probes this target every minute from outside and alerts after two consecutive failures. One message is sent per incident.';

/**
 * The body of a failure message: which host, which class, what it answered and
 * when the run of failures began. For the door, `detail` carries
 * `DOOR_HTTP …`/`DOOR_KEY_REFUSED …`, so the reason an MCP client is failing is
 * in the message and not only in D1.
 */
export function failureMessage(facts: FailureFacts): AlertMessage {
  return {
    title: titleFor(facts.alertClass),
    body: [
      `host: ${facts.host}`,
      `target: ${facts.target}`,
      `class: ${facts.alertClass}`,
      `status: ${facts.status === null ? 'no answer' : String(facts.status)}`,
      `first failure: ${iso(facts.firstFailureAt)}`,
      `detail: ${facts.detail === null || facts.detail === '' ? 'none' : facts.detail}`,
      '',
      CLOSING_LINE,
    ].join('\n'),
  };
}

/** The body of a recovery message: the same host, and that it answers again. */
export function recoveryMessage(facts: RecoveryFacts): AlertMessage {
  return {
    title: titleFor('recovered'),
    body: [
      `host: ${facts.host}`,
      `target: ${facts.target}`,
      'class: recovered',
      'status: 200',
      `first failure: ${iso(facts.firstFailureAt)}`,
      `recovered: ${iso(facts.recoveredAt)}`,
      '',
      'The target answers again and the incident is closed.',
    ].join('\n'),
  };
}

/** What a delivery attempt came to. */
export type DeliveryOutcome = 'sent' | 'refused' | 'unconfigured';

/** One alert POST's whole budget. The receiver is one HTTP call. */
const SEND_TIMEOUT_MS = 10_000;

/**
 * Posts one message to the operator's channel.
 *
 * `sent` is reserved for a 2xx answer: the incident is marked notified only on
 * the strength of this value, so a receiver that answers 500, times out or
 * refuses the connection leaves the alert pending and the next minute retries it.
 * `unconfigured` is the same nothing-happened answer for a deploy with no
 * webhook: the alert stays pending rather than being dropped.
 */
export async function sendAlert(
  webhookUrl: string | null,
  message: AlertMessage
): Promise<DeliveryOutcome> {
  if (webhookUrl === null) return 'unconfigured';

  let response: Response;
  try {
    response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        // ntfy's title header, spelled exactly as the receiver reads it.
        title: message.title,
        'content-type': 'text/plain; charset=utf-8',
      },
      body: message.body,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch {
    // The address is a secret and the failure is already recorded as "refused":
    // the next minute retries. Nothing about the address is logged or thrown.
    return 'refused';
  }

  try {
    await response.body?.cancel();
  } catch {
    // The answer's body is irrelevant to whether the alert landed.
  }

  return response.ok ? 'sent' : 'refused';
}

/** Epoch milliseconds as the timestamp an operator can read. */
function iso(ms: number): string {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : 'unknown';
}
