import "server-only";

// The device reachability probe (SHELL08-001, 04-api-design.md:251-267): a
// plain fetch against GET ${ORIGIN_BASE_URL}/health under a 3s abort budget,
// exposed to the operator BFF as device.status — the only device-touching
// procedure that RESOLVES on device failure (it reports the failure in-band
// instead of rejecting). The MCP SDK is never imported here: a probe built on
// the SDK's transport would inherit the 10s DEVICE_TIMEOUT_MS budget, which is
// exactly the full-busy wait this probe exists to cut short (the 3s budget is
// structurally independent of documents.list's).
//
// The four-state mapping is honest about WHO refused:
//  - 'ok'         — answered 2xx and self-reports healthy
//  - 'degraded'   — answered 2xx but its self-reported health is not 'ok'
//                   (a failing dependency must never read as unreachable —
//                   that is the false-alarm banner state)
//  - 'auth_failed' — the device (or its Access front) ANSWERED and refused us:
//                   401/403, a login redirect (never followed — redirect
//                   'manual'), or no ORIGIN_BASE_URL binding at all
//  - 'unreachable' — no HTTP answer ever came back (refused connect, abort
//                   budget, DNS)
//
// The response carries { reachable, state, latencyMs, checkedAt } and nothing
// else — no device internals (URLs, errno, Access diagnostics) ever leave this
// module.

import { getOriginAccessHeaders, getOriginBaseUrl } from "../../lib/env.server";

export type DeviceHealthState =
  | "ok"
  | "unreachable"
  | "auth_failed"
  | "degraded";

/** The resolved device.status contract — never a rejection on device failure. */
export type DeviceHealth = {
  reachable: boolean;
  state: DeviceHealthState;
  latencyMs: number;
  checkedAt: string;
};

/** The probe's own short budget — structurally separate from DEVICE_TIMEOUT_MS. */
const PROBE_TIMEOUT_MS = 3_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function probeDeviceHealth(): Promise<DeviceHealth> {
  const started = performance.now();
  const outcome = (
    reachable: boolean,
    state: DeviceHealthState,
  ): DeviceHealth => ({
    reachable,
    state,
    // Sub-millisecond precision so a genuinely measured fast outcome never
    // serializes as a canned 0.
    latencyMs: performance.now() - started,
    checkedAt: new Date().toISOString(),
  });

  const baseUrl = getOriginBaseUrl();
  // No origin binding: the operator world this state names is "the device
  // answered and refused us / the tunnel front is gone" — auth_failed, never
  // unreachable (a missing binding is a configuration refusal, not a machine
  // that failed to answer).
  if (baseUrl === null) {
    return outcome(false, "auth_failed");
  }

  // Access headers attach ONLY when the credential tuple is present — their
  // absence is precisely the operator-visible 403 condition being classified.
  const accessHeaders = getOriginAccessHeaders();

  try {
    const response = await fetch(`${baseUrl}/health`, {
      method: "GET",
      // A 3xx is the Access login redirect — a refusal to classify, never a
      // page to chase.
      redirect: "manual",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: accessHeaders ?? undefined,
    });

    if (response.status === 401 || response.status === 403) {
      return outcome(false, "auth_failed");
    }
    if (response.status >= 300 && response.status < 400) {
      return outcome(false, "auth_failed");
    }
    // Answered HTTP but the health check itself failed — up, not healthy.
    if (!response.ok) {
      return outcome(true, "degraded");
    }

    const body: unknown = await response.json().catch(() => null);
    if (isRecord(body) && body.status === "ok") {
      return outcome(true, "ok");
    }
    // 2xx whose self-reported health is not 'ok' (missing, or a failing
    // dependency like {"status":"degraded"}): reachable, degraded.
    return outcome(true, "degraded");
  } catch {
    // Refused connect, abort budget, DNS — no HTTP answer ever arrived.
    return outcome(false, "unreachable");
  }
}
