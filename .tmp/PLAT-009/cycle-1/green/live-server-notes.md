# PLAT-009 live-server verification (127.0.0.1:4113, worktree DB=holocron_nonprod)

- Frozen comparator (e2e-share-token-...0001): BEFORE edit and AFTER edit are
  byte-identical: 4029 bytes, sha256 fed80ec9626a967b808378b6cef8aa27c4c895a15989a89fb72a3c1fa601cb61,
  both before and after the slugifyText fallback landed. slugifyText is never
  invoked in this document's render path (no headings, no #-links), so the
  edit provably cannot move this value, matching AC-2/TC-1/TC-2's intent.
- This nonprod DB's `documents.created_at` is set to `now()` at seed time
  (packages/platform/src/db/seed-e2e.ts INSERT ... now(), no override), not
  pinned to the 2026-08-02 date baked into the frozen-comparator's committed
  fixture. articleHtml's formatDate() falls back to createdAt when `date` is
  null, so the live byte count (4029) and sha differ from the committed
  4026 / 8774761a...12b9 pair by the length of "September 7, 2026" vs
  "August 2, 2026" (+3 bytes) — a pre-existing environment/seed-timing
  condition, unaffected by this task's edit. The unit test (PLAT-006 AC-5,
  left unedited) is what actually re-proves the committed 4026/sha256 pair,
  by calling articleHtml on the literal FROZEN_COMPARATOR_DOC (fixed
  createdAt), independent of live DB seed time.
- share-e2e-long: 14 heading ids captured before and after the edit are
  byte-identical (see share-e2e-long-diff.txt, empty).
- share-e2e-plain: `id=""` count is 0 both before and after (no unsluggable
  heading is seeded there yet — PLAT-008 owns seeding that corpus and is
  blocked BY this task, i.e. PLAT-009 must land first so PLAT-008's future
  emoji heading never regresses to an empty id). `href="#"` count is 2 both
  before and after, from the unrelated non-http/non-anchor link fallback at
  article.ts:560 (`safeHref = href.startsWith('http') ? href : '#'`), which
  slugifyText's fallback does not touch. `href="#section"` count is 0 both
  before and after, consistent with no unsluggable heading present.
