/**
 * Red-hat 2026-09-06 sprint-02 follow-up — seed target guard must be a
 * fail-closed nonprod ALLOWLIST, not a prod denylist.
 *
 * The old guard (`if (!isProdDatabaseUrl(url)) return;`) refused only
 * `holocron`/`postgres`, so `seed-e2e --reset` was legal against ANY other
 * database name — which is exactly how `mortal_context` got TRUNCATEd
 * mid-sprint (twice in one day, see .spec/reviews/
 * red-hat-2026-09-06-web-client-sprint-02.md).
 *
 * UNIT_TEST_JUSTIFIED: assertSeedTargetAllowed is a pure string predicate
 * (URL in, throw or return) with zero I/O; the live refusal paths are
 * exercised by the seedDatabase/seedE2eDatabase Result wrapping and the
 * e2e:web pre-flight.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { assertSeedTargetAllowed } from '../../src/db/seed';

const PREV_OVERRIDE = process.env.HOLO_ALLOW_PROD_SEED;

afterEach(() => {
  if (PREV_OVERRIDE === undefined) delete process.env.HOLO_ALLOW_PROD_SEED;
  else process.env.HOLO_ALLOW_PROD_SEED = PREV_OVERRIDE;
});

describe('assertSeedTargetAllowed — fail-closed nonprod allowlist', () => {
  it('refuses mortal_context, holocron, postgres, unknown, and unparseable URLs', () => {
    delete process.env.HOLO_ALLOW_PROD_SEED;
    for (const url of [
      'postgres://127.0.0.1:5432/mortal_context',
      'postgres://127.0.0.1:5432/holocron',
      'postgres://127.0.0.1:5432/postgres',
      'postgres://127.0.0.1:5432/some_unknown_db',
      'not-a-url',
    ]) {
      expect(() => assertSeedTargetAllowed(url), url).toThrow(/refusing seed/);
    }
  });

  it('allows holocron_nonprod and holocron_test* only', () => {
    delete process.env.HOLO_ALLOW_PROD_SEED;
    expect(() =>
      assertSeedTargetAllowed('postgres://127.0.0.1:5432/holocron_nonprod')
    ).not.toThrow();
    expect(() =>
      assertSeedTargetAllowed('postgres://user:pw@db.local:5432/holocron_test_abc123')
    ).not.toThrow();
  });

  it('HOLO_ALLOW_PROD_SEED=1 still overrides the refusal', () => {
    process.env.HOLO_ALLOW_PROD_SEED = '1';
    expect(() => assertSeedTargetAllowed('postgres://127.0.0.1:5432/mortal_context')).not.toThrow();
  });
});
