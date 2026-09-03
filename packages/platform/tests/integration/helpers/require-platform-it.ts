/**
 * Fail-closed PLATFORM_IT gate for Fulcrum platform integration suites.
 *
 * Call at module load, before tests register. Unset PLATFORM_IT throws
 * with the literal `refusing skip-to-green` so the file cannot skip-to-green.
 */
import { afterEach, expect } from 'vitest';

let assertionCounterInstalled = false;

function installAssertionCounter(): void {
  if (assertionCounterInstalled) return;
  assertionCounterInstalled = true;
  afterEach(() => {
    const state = expect.getState();
    const title = String(state.currentTestName ?? '');
    const assertionCalls = Number(state.assertionCalls ?? 0);
    console.log(`FULCRUM_ASSERTION_COUNT ${JSON.stringify({ title, assertionCalls })}`);
  });
}

export function requirePlatformIt(label = 'Fulcrum platform suite'): void {
  if (process.env.PLATFORM_IT !== '1') {
    throw new Error(`PLATFORM_IT=1 required for ${label} — refusing skip-to-green`);
  }
  installAssertionCounter();
}
