/** One-off diagnostic for FIX-FUL-PLAT-023-2: reproduce the ASSAY capture's
 *  provider_error inside the SAME isolated fixture context the lane uses, to
 *  surface the real providerErrorMessage. No repo changes — probe only. */
import { createFulcrumTestContext } from '../../tests/harness/fulcrum-fixtures.ts';
import { runFulcrumModelCall } from '../../packages/platform/src/fulcrum/model-client.ts';

const ctx = await createFulcrumTestContext();
console.log('fixture db:', ctx.databaseName);
try {
  const t0 = Date.now();
  const call = await runFulcrumModelCall({
    role: 'divergent',
    prompt:
      'Emit a JSON array of 2 objects with keys claim_id (number) and text (short factual sentence). Emit ONLY the array.',
    runId: 'fix-023-2-probe',
    stepId: 'fix-023-2-probe-step',
    maxOutputTokens: 512,
    databaseUrl: ctx.databaseUrl,
  });
  console.log('elapsedMs:', Date.now() - t0);
  console.log('providerErrorCode:', call.providerErrorCode);
  console.log('providerErrorMessage:', call.providerErrorMessage);
  console.log('text head:', call.text.slice(0, 300));
} finally {
  await ctx.dispose();
}
