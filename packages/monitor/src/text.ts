/**
 * The monitor's text and error hygiene.
 *
 * Nothing here knows about a page, an archive door, D1 or an incident. Every
 * answer this module gives is about a value it was handed: a setting trimmed or
 * read as absent, a thrown value named as one harmless phrase, an address
 * scrubbed out of text, a URL's host, or a message flattened onto one line. The
 * reason it is a module of its own is that a detail built from these helpers is
 * stored in a `probe_results` row and quoted in an alert, so the shape it may take
 * — one line, no address, a known length — is a contract two probes share rather
 * than something either probe owns.
 *
 * Two rules carry the module:
 *
 * 1. **A probe never leaks.** The canary address and the door key are Worker
 *    secrets, and a runtime is happy to name them in a message. `scrubAddresses`
 *    is the one place a string is made safe to store and quote.
 * 2. **A probe never throws while explaining itself.** `hostOf` answers null for a
 *    value that is not a URL, and `reasonOf` answers a phrase for a value that is
 *    not an `Error`: a failure being described must not become a second failure.
 */

/** A trimmed string, or null when the value is absent or blank. */
export function speakable(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Collapses every whitespace run to one space: a detail is one line in an alert. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * A thrown value as one harmless phrase.
 *
 * The address is scrubbed out of whatever the runtime said, because a fetch
 * failure names the endpoint it failed on in some runtimes and that endpoint is
 * a Worker secret. A timeout is named by its own classification rather than by
 * a message, so it reads the same in workerd and in Node.
 */
export function reasonOf(error: unknown, address?: string, timeoutMs?: number): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') {
    return timeoutMs === undefined ? 'timeout' : `timeout after ${timeoutMs} ms`;
  }
  const message = error instanceof Error ? error.message : String(error);
  const flat = message === '' ? 'no answer' : message;
  return scrubAddresses(flat, address);
}

/**
 * Removes every address from a line of text.
 *
 * Two passes, because a message may carry either shape: the exact address the
 * caller knows about, and any URL the runtime printed of its own accord. What
 * survives is the part that helps — `connect ECONNREFUSED` — and never a host.
 */
export function scrubAddresses(text: string, address?: string): string {
  let scrubbed = text;
  if (address !== undefined && address !== '') {
    scrubbed = scrubbed.split(address).join('[target]');
    const host = hostOf(address);
    if (host !== null) scrubbed = scrubbed.split(host).join('[target]');
  }
  return scrubbed.replace(/https?:\/\/\S+/g, '[target]');
}

/** A URL's host, or null when it is not a URL. Never throws. */
export function hostOf(address: string | undefined): string | null {
  if (address === undefined || address === '') return null;
  try {
    return new URL(address).host;
  } catch {
    return null;
  }
}
