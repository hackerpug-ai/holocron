/**
 * MON-003 — the two targets the monitor probes.
 *
 * There are exactly two, and they are different kinds of thing:
 *
 * | target   | what it opens                               | who says what happened |
 * |----------|---------------------------------------------|------------------------|
 * | `pages`  | a plain GET of the canary page              | `probe.ts`             |
 * | `door`   | an MCP handshake and a `tools/list`         | `door-probe.ts`        |
 *
 * They are listed here, and only here, so the failure counts can never be
 * shared: `probe_results.target` is the column the incident rule groups by, so a
 * page and a door that each fail once are two single failures and not one
 * double failure. Their classes are disjoint — a page raises `down` or
 * `wrong_content`, the door raises `door` — and that is what keeps one title
 * from being used for the other thing.
 *
 * The door is the archive door's own public `/mcp` address, probed from the
 * outside with a real `archive:read` client (DPRB-001). The monitor deliberately
 * has no service binding to it: a probe from inside the account would prove that
 * the Worker answers Cloudflare, not that a reader can reach it — the same reason
 * `global_fetch_strictly_public` is set on the deploy unit.
 */
import type { DoorProbeInput } from './door-probe';
// DPRB-001's module: one verdict, classified and scrubbed. Imported, never
// re-implemented — a second door check would be a second door contract.
import { probeDoor } from './door-probe';
import { type ProbeResult, probePages } from './probe';
import { hostOf, reasonOf, speakable } from './text';

/** The vars and secrets the two targets read. */
export interface TargetEnv {
  /** The canary page's address. A Worker secret. */
  readonly CANARY_URL?: string;
  /** The marker a serving page carries. A var. */
  readonly CANARY_MARKER?: string;
  /** The archive door's `/mcp` address. A var, repointed by Sprint 08. */
  readonly DOOR_PROBE_URL?: string;
  /** The door's `archive:read` bearer. A Worker secret. */
  readonly DOOR_PROBE_KEY?: string;
}

/** One probed target: its id, the host its messages name, and its probe. */
export interface ProbedTarget {
  readonly id: 'pages' | 'door';
  /** The host named in an alert body. Never a path, a query or a key. */
  readonly host: (env: TargetEnv) => string;
  readonly probe: (env: TargetEnv, now: () => number) => Promise<ProbeResult>;
}

/**
 * The registry. Order is the order the minute probes them: the page first,
 * because it is the reader's surface and the one that must be recorded even if
 * the door's probe then fails.
 */
export const TARGETS: readonly ProbedTarget[] = [
  {
    id: 'pages',
    host: (env) => hostLabel(env.CANARY_URL),
    probe: (env, now) => probePages(env, now),
  },
  {
    id: 'door',
    host: (env) => hostLabel(env.DOOR_PROBE_URL),
    probe: (env, now) => probeDoorTarget(env, now),
  },
];

/** The host an alert names, or an honest label when the deploy has no address. */
function hostLabel(address: string | undefined): string {
  return hostOf(address) ?? 'unconfigured target';
}

/**
 * Probes the archive door through DPRB-001 and resolves exactly one result.
 *
 * Never rejects: a misconfigured address, a refused key and a door that answers
 * 500 all become a `door` row (or an `unconfigured` one), because the row is the
 * record that the probe happened at all. The verdict's `reason` is prefixed to
 * its scrubbed `detail` so the message body carries `DOOR_HTTP …` or
 * `DOOR_KEY_REFUSED …` whole.
 */
async function probeDoorTarget(env: TargetEnv, now: () => number = Date.now): Promise<ProbeResult> {
  const url = speakable(env.DOOR_PROBE_URL);
  const key = speakable(env.DOOR_PROBE_KEY);

  if (url === null || key === null) {
    // A half-configured door is a setup gap, not an outage: one row, no alert.
    const missing = url === null ? 'DOOR_PROBE_URL' : 'DOOR_PROBE_KEY';
    return {
      target: 'door',
      class: 'unconfigured',
      httpStatus: null,
      detail: `${missing} is not installed`,
      at: now(),
    };
  }

  try {
    const input: DoorProbeInput = { url, key };
    const verdict = await probeDoor(input);

    if (verdict.ok) {
      return {
        target: 'door',
        class: 'ok',
        httpStatus: null,
        detail: `${verdict.server} answered ${verdict.toolCount} tools in ${verdict.ms} ms`,
        at: now(),
      };
    }

    return {
      target: 'door',
      class: 'door',
      httpStatus: null,
      // `DOOR_HTTP HTTP 500 …` / `DOOR_KEY_REFUSED KEY_UNKNOWN …`: the reason the
      // operator needs, with the key already scrubbed by the probe itself.
      detail: `${verdict.reason} ${verdict.detail}`,
      at: now(),
    };
  } catch (error) {
    // A probe that throws is still a probe that happened: it is a door failure,
    // because nothing about an unopenable door is the page's problem.
    return {
      target: 'door',
      class: 'door',
      httpStatus: null,
      detail: `door probe failed: ${reasonOf(error, url)}`,
      at: now(),
    };
  }
}
