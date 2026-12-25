/**
 * The ONE definition site for the device-state copy. The banner and the
 * operator EmptyState both read from here, so one edit changes every signed-in
 * failure surface together. The public reader does not: a visitor's failure
 * page has its own wording. Literals are pinned by the locked flow specs and
 * the gate's human read — no paraphrase.
 *
 * Classification seam (SHELL08-001's taxonomy): any non-401/403 device
 * failure is `asleep` (the umbrella device-problem state); an explicit
 * 401/403 is `unauthorized`. SHELL08-002 feeds this union from
 * `device.status` outcomes.
 */
export type DeviceFailureState = "asleep" | "unauthorized";

export const DEVICE_STATE_COPY: Record<
  DeviceFailureState,
  { primary: string; muted: string; actionLabel: string }
> = {
  asleep: {
    primary: "your holocron is asleep",
    muted: "Everything here needs the device. Nothing has been lost.",
    actionLabel: "Retry",
  },
  unauthorized: {
    primary: "your holocron is asking you to sign in again",
    muted:
      "The device is awake, but it refused this browser's credentials. Nothing has been lost.",
    actionLabel: "Sign in again",
  },
};
