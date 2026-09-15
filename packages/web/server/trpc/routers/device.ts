// The device router (SHELL08-001). `status` (04-api-design.md:251-267) is the
// BFF's reachability probe: z.object({}) in — explicit, like every procedure
// here — and { reachable, state, latencyMs, checkedAt } out. It is the ONLY
// device-touching procedure that resolves on device failure: the probe reports
// the failure in-band (CAP-BFF-05), while every other device hop rejects
// through the mcp.ts classifier.

import { z } from "zod";

import { probeDeviceHealth } from "../../device/status";
import { protectedProcedure, trpc } from "../trpc";

export const deviceRouter = trpc.router({
  status: protectedProcedure.input(z.object({})).query(async () => {
    return probeDeviceHealth();
  }),
});
