/**
 * Pins `formatCount` as it is today, before the migrate commands are made to
 * share it.
 *
 * Every migrate line that prints a row count prints it through a thousands
 * separator, and the printed bytes are the contract a gate step reads. Three
 * commands grew their own copy of that formatter — `parity.ts`'s
 * `humanCount`, `cli/commands/migrate.ts`'s private `humanCount`, and
 * `inventory.ts`'s `COUNT` constant — and `delta-time.ts` and
 * `known-answers.ts` write the same `toLocaleString('en-US')` inline. This
 * test fixes the one implementation's output so consolidating the copies cannot
 * silently change a byte: `0` stays `0`, the first separator appears at four
 * digits, and a negative value keeps its sign.
 *
 * UNIT_TEST_JUSTIFIED: `formatCount` is a pure number-to-string function with
 * no I/O and no state; the live output of the commands that call it is covered
 * by the migrate integration lanes.
 */
import { describe, expect, it } from 'vitest';
import { formatCount } from '../../src/migrate/export.ts';

describe('formatCount — the one count formatter every migrate line uses', () => {
  it('prints 0 as 0', () => {
    expect(formatCount(0)).toBe('0');
  });

  it('prints three digits with no separator', () => {
    expect(formatCount(999)).toBe('999');
  });

  it('prints four digits with one separator', () => {
    expect(formatCount(1000)).toBe('1,000');
  });

  it('prints seven digits with two separators', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
  });

  it('keeps the sign on a negative value', () => {
    expect(formatCount(-1)).toBe('-1');
  });
});
