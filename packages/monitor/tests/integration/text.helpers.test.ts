/**
 * RS-2 — the monitor's string and error hygiene helpers, pinned.
 *
 * These four helpers know nothing about a page, a door or D1: they flatten a
 * value for a log line, name a thrown value as one harmless phrase, scrub an
 * address out of text and read a URL's host. They are the monitor's whole
 * text-hygiene vocabulary, and a detail they produce is stored in D1 and quoted
 * in an alert, so their behavior is a contract rather than an implementation
 * choice.
 *
 * This file exists to make that contract hold still while the helpers move out of
 * the page probe into a module of their own. Every case asserts today's observed
 * behavior — not what the helpers ought to do — so the move is proven to change
 * no answer they give. The lane's stdout is its evidence (vitest's `verbose`
 * reporter keeps a passing case's output in the log), so each case prints what it
 * observed.
 */
import { describe, expect, it } from 'vitest';
import { hostOf, reasonOf, scrubAddresses, speakable } from '../../src/probe';

describe('the monitor text helpers', () => {
  it('TEXT-SPEAKABLE-TRIMS', () => {
    const trimmed = speakable('  x  ');
    const blank = speakable('   ');
    const absent = speakable(undefined);
    console.info(
      `text: speakable('  x  ')=${JSON.stringify(trimmed)} speakable('   ')=${JSON.stringify(blank)} speakable(undefined)=${JSON.stringify(absent)}`
    );

    // A value is trimmed, and a blank one is absent rather than empty.
    expect(trimmed).toBe('x');
    expect(blank).toBeNull();
    expect(absent).toBeNull();
  });

  it('TEXT-HOSTOF-NEEDS-A-URL', () => {
    const notAUrl = hostOf('not a url');
    const host = hostOf('https://secret.example/x');
    const absent = hostOf(undefined);
    console.info(
      `text: hostOf('not a url')=${JSON.stringify(notAUrl)} hostOf('https://secret.example/x')=${JSON.stringify(host)} hostOf(undefined)=${JSON.stringify(absent)}`
    );

    // Never throws: a string that is not a URL reads as "no host at all".
    expect(notAUrl).toBeNull();
    expect(host).toBe('secret.example');
    expect(absent).toBeNull();
  });

  it('TEXT-SCRUB-ADDRESSES-LEAVES-NO-URL', () => {
    const scrubbed = scrubAddresses('GET https://secret.example/x failed');
    const withKnownAddress = scrubAddresses(
      'connect ECONNREFUSED https://secret.example/x',
      'https://secret.example/x'
    );
    console.info(
      `text: scrubAddresses(url)=${JSON.stringify(scrubbed)} scrubAddresses(known)=${JSON.stringify(withKnownAddress)}`
    );

    // A URL the runtime printed on its own is scrubbed, whole, to one marker.
    expect(scrubbed).toBe('GET [target] failed');
    // The caller's own address is scrubbed by name first, then by host.
    expect(withKnownAddress).toBe('connect ECONNREFUSED [target]');
  });

  it('TEXT-REASONOF-NAMES-A-TIMEOUT', () => {
    const timeout = new Error('the request was aborted');
    timeout.name = 'TimeoutError';
    const named = reasonOf(timeout, 'https://secret.example/x', 5_000);
    const message = reasonOf(new Error('connect ECONNREFUSED'));
    console.info(
      `text: reasonOf(TimeoutError)=${JSON.stringify(named)} reasonOf(Error)=${JSON.stringify(message)}`
    );

    // A timeout is named by its classification and its budget, never by a message.
    expect(named).toBe('timeout after 5000 ms');
    // Anything else is its own words, flat, with no address left in them.
    expect(message).toBe('connect ECONNREFUSED');
  });
});
