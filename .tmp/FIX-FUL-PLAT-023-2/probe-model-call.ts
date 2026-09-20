/** One-off diagnostic for FIX-FUL-PLAT-023-2: surface the real provider error
 *  the ASSAY capture invocations hit. No DB, no repo changes — read-only probe. */
import { runFulcrumModelCall } from '../../packages/platform/src/fulcrum/model-client.ts';

const t0 = Date.now();
const call = await runFulcrumModelCall({
  role: 'divergent',
  prompt:
    'Emit a JSON array of 2 objects with keys claim_id (number) and text (short factual sentence). Emit ONLY the array.',
  runId: 'fix-023-2-probe',
  stepId: 'fix-023-2-probe-step',
  maxOutputTokens: 512,
});
console.log(JSON.stringify({ elapsedMs: Date.now() - t0 }, null, 2));
console.log('providerErrorCode:', call.providerErrorCode);
console.log('providerErrorMessage:', call.providerErrorMessage);
console.log('text head:', call.text.slice(0, 200));
console.log('telemetryId:', call.telemetryId);
