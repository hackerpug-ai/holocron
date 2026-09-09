/**
 * FUL-PLAT-028 cycle-5 — feeds the REAL, live-captured Muse-Glimmer raw
 * response content (fetched from the actual fleet during this cycle's
 * substrate investigation; see .tmp/FUL-PLAT-028/env-muse-glimmer-fix/) into
 * the actual production parseEmittedArray(), proving the parser fix
 * correctly extracts a non-empty final-channel array from the genuine
 * two-channel format when the model DOES emit content (complementary to
 * the live end-to-end run, which happened to get a legitimate empty
 * refutation array for its single real CHALLENGE call).
 */
import { readFileSync } from 'node:fs';
import { parseEmittedArray } from '../../../packages/platform/src/fulcrum/binding-attempts.ts';

const raw = readFileSync(
  '.tmp/FUL-PLAT-028/env-muse-glimmer-fix/after-inference1-chat.txt',
  'utf8'
);
const payload = JSON.parse(raw.split('\n')[1]!.trim());
const rawOutput: string = payload.choices[0].message.content;
console.log('rawOutput length:', rawOutput.length);
console.log('rawOutput starts with reasoning channel:', rawOutput.startsWith('to=self'));
console.log('rawOutput contains to=user marker:', rawOutput.includes('to=user<|message|>'));

// Sanity: whole-string JSON.parse must fail (this is the real symptom).
let wholeStringParses = true;
try {
  JSON.parse(rawOutput.trim());
} catch {
  wholeStringParses = false;
}
console.log('whole-string JSON.parse succeeds (should be false):', wholeStringParses);

const result = parseEmittedArray(rawOutput);
console.log('parseEmittedArray result:', JSON.stringify(result));

if (wholeStringParses) {
  console.error('RESULT: FAIL — expected the whole raw two-channel string to be invalid JSON');
  process.exit(1);
}
if (!result.ok) {
  console.error('RESULT: FAIL — parser did not extract the final-channel array:', result.reason);
  process.exit(1);
}
if (result.items.length !== 2) {
  console.error('RESULT: FAIL — expected 2 extracted items, got', result.items.length);
  process.exit(1);
}
console.log('RESULT: PASS — parser extracted', result.items.length, 'items from the real two-channel response:', result.items);
