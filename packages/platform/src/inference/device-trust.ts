/**
 * HIVE-005 — the device's trusted endpoints, as data rather than as literals.
 *
 * Three device-mode checks used to hold machine names in a regular expression:
 * the router endpoint `assertModelRequestAccountingSnapshot` and
 * `isAllowedFleetRouterEndpoint` accepted, and the two per-call mini checks that
 * read `x-litellm-model-api-base`. Those names are device facts, and the hive's
 * import graph reaches this file, so they live in `fleet/device-trust.json` beside
 * the fleet manifest and this module turns them back into the exact test the
 * regular expressions made: `http` or `https`, a listed host, the listed port and
 * the listed path, compared case-insensitively, with nothing else in the string.
 *
 * The answers are unchanged endpoint for endpoint — `/v1/` with a trailing slash is
 * still refused, an unlisted host is still refused, and `HTTPS://LOCALHOST:4545/V1`
 * is still accepted.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { platformPackageRoot } from '../fleet/manifest';

/** One trusted endpoint family: the hosts, the port and the path it allows. */
interface EndpointPolicy {
  readonly hosts: readonly string[];
  readonly port: number;
  readonly path: string;
}

interface DeviceTrustDocument {
  readonly router: EndpointPolicy;
  readonly mini: EndpointPolicy;
}

/** The data file, beside the fleet manifest the platform already ships. */
export function deviceTrustPath(): string {
  return join(platformPackageRoot(), 'fleet', 'device-trust.json');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function policyOf(value: unknown, name: string): EndpointPolicy {
  if (typeof value !== 'object' || value === null) {
    throw new Error(`device-trust.json: "${name}" is not an object`);
  }
  const record = value as Record<string, unknown>;
  const hosts = record.hosts;
  const port = record.port;
  const path = record.path;
  if (!Array.isArray(hosts) || hosts.length === 0) {
    throw new Error(`device-trust.json: "${name}.hosts" is not a non-empty list`);
  }
  for (const host of hosts) {
    if (typeof host !== 'string' || host.length === 0) {
      throw new Error(`device-trust.json: "${name}.hosts" holds a value that is not a host`);
    }
  }
  if (typeof port !== 'number' || !Number.isInteger(port) || port <= 0) {
    throw new Error(`device-trust.json: "${name}.port" is not a port`);
  }
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new Error(`device-trust.json: "${name}.path" is not a path`);
  }
  return { hosts: hosts as string[], port, path };
}

/** The document, read once per process; a malformed file fails closed. */
let document: DeviceTrustDocument | null = null;

function deviceTrust(): DeviceTrustDocument {
  if (document !== null) return document;
  const parsed: unknown = JSON.parse(readFileSync(deviceTrustPath(), 'utf8'));
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('device-trust.json: the document is not an object');
  }
  const record = parsed as Record<string, unknown>;
  document = {
    router: policyOf(record.router, 'router'),
    mini: policyOf(record.mini, 'mini'),
  };
  return document;
}
/** The exact test one policy makes: scheme, host, port and path, anchored. */
function endpointTest(policy: EndpointPolicy): RegExp {
  const hosts = policy.hosts.map(escapeRegExp).join('|');
  return new RegExp(`^https?:\\/\\/(?:${hosts}):${policy.port}${escapeRegExp(policy.path)}$`, 'i');
}

const tests = new Map<string, RegExp>();

function testFor(name: 'router' | 'mini'): RegExp {
  const cached = tests.get(name);
  if (cached !== undefined) return cached;
  const built = endpointTest(deviceTrust()[name]);
  tests.set(name, built);
  return built;
}

/**
 * The device fleet router endpoints, exactly as the regular expression accepted
 * them: `http`/`https`, one of the document's router hosts, its port, `/v1`.
 */
export function isTrustedDeviceRouterEndpoint(endpoint: string | null | undefined): boolean {
  if (typeof endpoint !== 'string') return false;
  return testFor('router').test(endpoint);
}

/**
 * The device's own two model servers, exactly as the regular expression accepted
 * them: `http`/`https`, one of the document's mini hosts, its port, `/v1`.
 */
export function isTrustedDeviceMiniEndpoint(endpoint: string | null | undefined): boolean {
  if (typeof endpoint !== 'string') return false;
  return testFor('mini').test(endpoint);
}
