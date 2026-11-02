/**
 * DOOR-010 — the passage chunker, ported from the device's
 * `packages/platform/src/inference/chunk.ts`.
 *
 * The pre-split device splits a document into ~512-token passages with 64
 * tokens of overlap. At the device's 4-characters-per-token estimate that is
 * exactly 2048 characters per passage with 256 characters of overlap, which is
 * the behavior this port keeps unchanged: the same window size, the same
 * whitespace-aware soft break, the same situating header, and the same empty
 * result for whitespace-only input.
 *
 * Why a port instead of an import: `packages/platform` is write-prohibited for
 * this task and the archive Worker must not depend on the device's package. The
 * algorithm is pure and imports nothing, so the port carries no dialect change.
 *
 * The output is plain objects; persistence to D1's `passages` table (and the
 * FTS5 rows its triggers maintain) happens in the door's `store_document`
 * batch, never here.
 */

/** Approximate characters per token for English prose (the device's estimate). */
export const CHARS_PER_TOKEN = 4;

/** Default window: 512 tokens at 4 characters each. */
export const MAX_PASSAGE_CHARS = 2048;

/** Default overlap: 64 tokens at 4 characters each. */
export const PASSAGE_OVERLAP_CHARS = 256;

/** Options for {@link chunkDocument}. */
export type ChunkDocumentOptions = {
  /** Document title used in the situating header (self-locating context). */
  readonly title?: string;
  /** Max characters per passage. Defaults to {@link MAX_PASSAGE_CHARS}. */
  readonly maxChars?: number;
  /** Overlap in characters between consecutive passages. Defaults to {@link PASSAGE_OVERLAP_CHARS}. */
  readonly overlapChars?: number;
};

/** One passage as the chunker returns it, before the door assigns ids. */
export type PassageChunk = {
  /** Passage body (the document text slice, without the situating header). */
  readonly text: string;
  /** 0-based order within the source document. */
  readonly ordinal: number;
  /** Estimated token count of `text` (never 0 for a non-empty passage). */
  readonly tokenCount: number;
  /** Inclusive character offset in the original document. */
  readonly startOffset: number;
  /** Exclusive character offset in the original document. */
  readonly endOffset: number;
  /** Self-locating header so a chunk can stand alone at retrieve time. */
  readonly situatingHeader: string;
};

/** Estimate a token count from character length, exactly as the device does. */
export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / CHARS_PER_TOKEN));
}

/** Build a non-empty situating header so every passage is self-locating. */
export function buildSituatingHeader(opts: {
  readonly title?: string;
  readonly ordinal: number;
  readonly total?: number;
}): string {
  const title = (opts.title ?? '').trim() || 'Untitled';
  const index = opts.ordinal + 1;
  if (opts.total !== undefined && opts.total > 0) {
    return `Document: ${title} | Passage ${index}/${opts.total}`;
  }
  return `Document: ${title} | Passage ${index}`;
}

/**
 * Split `text` into ~2048-character passages with 256 characters of overlap and
 * situating headers.
 *
 * - Empty / whitespace-only input → []
 * - Short text fitting in one window → a single passage, ordinal 0
 * - Long docs → two or more passages; content past character 8000 survives in
 *   later passages because the window is bounded and overlapped, not truncated
 *
 * The soft break prefers the last paragraph, line or space near the window end
 * so a passage rarely splits mid-word, and the next window rewinds by the
 * overlap so a sentence spanning a boundary lands whole in one passage.
 */
export function chunkDocument(text: string, opts: ChunkDocumentOptions = {}): PassageChunk[] {
  const maxChars = opts.maxChars ?? MAX_PASSAGE_CHARS;
  const overlapChars = opts.overlapChars ?? PASSAGE_OVERLAP_CHARS;

  if (maxChars <= 0) {
    throw new Error(`chunkDocument: maxChars must be positive (got ${maxChars})`);
  }
  if (overlapChars < 0 || overlapChars >= maxChars) {
    throw new Error(
      `chunkDocument: overlapChars must be in [0, maxChars) (got overlapChars=${overlapChars}, maxChars=${maxChars})`
    );
  }

  // Empty / whitespace-only → zero passages.
  if (text.length === 0 || text.trim().length === 0) {
    return [];
  }

  const stride = Math.max(1, maxChars - overlapChars);

  // First pass: collect raw text windows.
  const windows: Array<{ text: string; startOffset: number }> = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + maxChars, text.length);
    // Prefer breaking on whitespace near the window end (structure-aware soft break).
    let sliceEnd = end;
    if (end < text.length) {
      const searchFrom = Math.max(start + Math.floor(maxChars * 0.6), start + 1);
      const window = text.slice(searchFrom, end);
      const lastBreak = Math.max(
        window.lastIndexOf('\n\n'),
        window.lastIndexOf('\n'),
        window.lastIndexOf(' ')
      );
      if (lastBreak > 0) {
        sliceEnd = searchFrom + lastBreak + 1;
      }
    }
    const slice = text.slice(start, sliceEnd);
    if (slice.length > 0) {
      windows.push({ text: slice, startOffset: start });
    }
    if (sliceEnd >= text.length) break;
    // Advance with overlap: next start rewinds by overlapChars from sliceEnd.
    const next = sliceEnd - overlapChars;
    start = next <= start ? sliceEnd : next;
  }

  // Safety: if soft-break logic produced nothing, fall back to hard windows.
  if (windows.length === 0) {
    for (let i = 0; i < text.length; i += stride) {
      windows.push({
        text: text.slice(i, Math.min(i + maxChars, text.length)),
        startOffset: i,
      });
    }
  }

  const total = windows.length;
  return windows.map((window, ordinal) => {
    // Clamp to maxChars if the soft break still overshot (belt and suspenders).
    let body = window.text;
    if (body.length > maxChars) {
      body = body.slice(0, maxChars);
    }
    return {
      text: body,
      ordinal,
      tokenCount: estimateTokenCount(body),
      startOffset: window.startOffset,
      endOffset: window.startOffset + body.length,
      situatingHeader: buildSituatingHeader({ title: opts.title, ordinal, total }),
    };
  });
}
