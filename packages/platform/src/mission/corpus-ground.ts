/**
 * FIX-HIVE-008-1 — honest corpus grounding between CHALLENGE and the evidence gate.
 *
 * A hive research run retrieves passages with `rrfHybridSearch`, which asserts no
 * grade about what it found (see `runtime.ts` `mapRrfHitsToEvidenceGateInput`). This
 * module is the one place that turns those retrieved rows into graded evidence, and
 * it takes every number from what the run's own corpus records:
 *
 *   grade         `gradeEvidence` over the provenance row's own url, domain,
 *                 publication date and text — no model proposal, so the grade is the
 *                 source tier minus the recorded penalties.
 *   entailment    `scoreEntailmentBatch` with its decoys and forward/reverse framing,
 *                 judged by the stage's pinned role (the hive's `convergent`), mapped
 *                 to a score by `LABEL_TO_SCORE`.
 *   disconfirm    `runDisconfirmationProbe` over the run's OWN corpus through
 *                 `rrfHybridSearch`; `disconfirmationResolved` means "the probe
 *                 completed", never "counter-evidence was found".
 *   source text   `createProvenanceStore` + `assertQuoteAttested`: the row's text is
 *                 attested under its own sha256 and the quote must be inside it.
 *
 * There is a second basis beside the web one, and it answers the question a corpus with
 * no recorded host can still answer: are these bytes the document the owner's library
 * holds? A row whose url is `holocron://document/<id>`, whose `document_id` is `<id>`,
 * and whose `content_hash` re-computes over `<id>`, a NUL byte and the bytes its own
 * passages carry is attested on that digest, graded on one named ceiling, and counted
 * once per document (`document_id` is its `sourceId`). A web-sourced row keeps its
 * domain-based grade: the archive basis is reached only when the web basis grounds
 * nothing for that probe. Identity, bytes and digest must all re-compute, so a wrong
 * join can only refuse a row — it cannot manufacture the recorded digest.
 *
 * What this module deliberately does not do: it states no admission floor, it never
 * decides admission (`evaluateEvidenceGate` is the only decision), it imports nothing
 * from `web/` or `fulcrum/`, and it never writes a `research_web_calls` row — a corpus
 * probe makes no web call, so its hits carry no HTTP status, no cost and no call id,
 * and the probe store is the in-memory one.
 *
 * A row whose provenance cannot be resolved, whose `content_hash` does not bind its
 * `normalized_text`, or whose quote is not inside that text keeps `grade: 1`,
 * `entailment: 0` and `disconfirmationResolved: false` and is left for the gate to
 * refuse. This module makes admission possible and honest; it never repairs a row.
 */
import type { Db, Sql } from '../db/client.ts';
import { createDb, createSql } from '../db/client.ts';
import {
  createMemoryDisconfirmProbeStore,
  runDisconfirmationProbe,
} from '../research/disconfirm.ts';
import {
  buildEntailmentWindow,
  type EntailmentLabel,
  scoreEntailmentBatch,
} from '../research/entailment.ts';
import type { EvidenceGateInput } from '../research/evidence-gate.ts';
import { gradeEvidenceSet } from '../research/grade.ts';
import {
  assertQuoteAttested,
  createProvenanceStore,
  type ProvenanceStore,
  sha256Text,
} from '../research/provenance.ts';
import { type EmbedFn, rrfHybridSearch } from '../search/rrf.ts';

/**
 * The two shapes this stage hands to modules that were written for web acquisition —
 * the probe's `SearchHit` and the provenance store's `ProvenanceRecord` — each name a
 * provider, and neither type has a "corpus" member. A corpus row was not fetched by
 * Jina or Exa, so this value is a vocabulary requirement of those shapes and nothing
 * else: it is never persisted, never read back, and no `research_web_calls` row exists
 * for a corpus read. Everything either shape records about a web call says none was
 * made — `httpStatus` null, `costUsd` null, `webCallId` ''.
 */
const CORPUS_PROVIDER_LABEL = 'jina' as const;

export type CorpusSearchHit = {
  url: string;
  title: string;
  snippet: string;
  inlineContent: string | null;
  publishedAt: string | null;
  httpStatus: number | null;
  provider: 'jina' | 'exa';
  costUsd: number | null;
  webCallId: string;
};

/**
 * How many characters two slices of one document share.
 *
 * `chunkDocument()` joins its slices with `overlap` tokens of the previous slice, and
 * one token is `CHARS_PER_TOKEN` characters: the defaults it is called with here (512
 * tokens per slice, 64 tokens of overlap, 4 characters per token) make that 256
 * characters. A slice that was shorter than the overlap repeats nothing, because the
 * next slice starts where it ended.
 */
const ARCHIVE_CHUNK_OVERLAP_CHARS = 256;

/**
 * The tier an attested archive document reaches — the same number the source-tier rule
 * states for an institutional reference host, and the ceiling the two grader penalties
 * are subtracted from. It is a ceiling and never a floor: a document with no recorded
 * publication date and fewer than 500 attested characters grades 2 and the gate refuses
 * it at its own floor.
 */
export const ARCHIVE_ATTESTED_TIER = 4;

/**
 * One `sources` row that could ground an evidence row, as the corpus records it.
 * `contentHash` is the row's own `content_hash`, `text` its `normalized_text`, and
 * `passages` the slices of one document that its own `passages` rows hold — which is
 * what an archive row's bytes have to be read from, because its `normalized_text` is
 * NULL in every corpus the hive runs on.
 */
export type CorpusProvenance = {
  sourceId: string;
  sourceKind: string;
  documentId: string | null;
  url: string;
  canonicalDomain: string | null;
  publishedAt: string | null;
  text: string;
  contentHash: string | null;
  passages: ReadonlyArray<{ ordinal: number; text: string }>;
};

/** One evidence row to ground: which row, which claim, and the quote to attest. */
export type CorpusProbe = {
  evidenceId: string;
  claimId: string;
  sourceId: string;
  quote: string;
};

/** Why a row could not be grounded. Every reason leaves the row at the honest floor. */
export type CorpusProvenanceRefusal =
  | 'NO_PROVENANCE'
  | 'AMBIGUOUS_PROVENANCE'
  | 'QUOTE_NOT_ATTESTED'
  | 'CONTENT_HASH_MISMATCH'
  | 'ARCHIVE_IDENTITY_MISSING'
  | 'ARCHIVE_TEXT_UNRECOVERABLE';

/** Which question grounded a row: where its text came from, or what document it is. */
export type CorpusProvenanceBasis = 'web' | 'archive';

export type CorpusGroundedRow = {
  evidenceId: string;
  claimId: string;
  basis: CorpusProvenanceBasis;
  provenance: CorpusProvenance;
  quote: string;
  sourceText: string;
};

export type CorpusProvenanceResolution = {
  grounded: CorpusGroundedRow[];
  refused: Array<{ evidenceId: string; reason: CorpusProvenanceRefusal }>;
};

/** One `sources` row as the provenance read returns it, before the date is parsed. */
type RawProvenanceRow = {
  probe_source_id: string;
  source_id: string;
  source_kind: string | null;
  document_id: string | null;
  url: string | null;
  source_domain: string | null;
  metadata_json: string | null;
  normalized_text: string | null;
  content_hash: string | null;
  passages_json: string | null;
};

/**
 * Every `sources` row that could ground each probe, in ONE statement: the probe's own
 * row, plus every row whose `normalized_text` contains the probe's quote, with that
 * row's own passages aggregated beside it.
 *
 * The containment leg is what joins a retrieved passage to the row that recorded where
 * the text came from: `writeDocumentCorpus` writes a `holocron://document/<id>` source
 * with no `normalized_text`, and `importBindingPackSources` writes the same text with a
 * real url, domain and hash — but no passages. Retrieval can only see the first, so the
 * second is found by its content.
 *
 * The passages aggregate is what an archive row's bytes are reconstructed from: one
 * correlated subquery inside the same round trip, so a stage invocation still reads the
 * corpus once. It carries only `ordinal` and the slice's own text — never the
 * `situating_header`, which the writer generated rather than took from the document.
 */
export async function readCorpusProvenance(
  sql: Sql,
  probes: ReadonlyArray<{ sourceId: string; quote: string }>
): Promise<Map<string, CorpusProvenance[]>> {
  const byProbe = new Map<string, CorpusProvenance[]>();
  if (probes.length === 0) return byProbe;

  const sourceIds = probes.map((probe) => probe.sourceId);
  const quotes = probes.map((probe) => probe.quote);

  // `quote` is a column of the probe CTE; `position(<quote> in <text>)` is the corpus
  // containment test. One statement, one round trip, for every evidence row.
  const rows = await sql<RawProvenanceRow[]>`
    WITH probes AS (
      SELECT * FROM unnest(${sourceIds}::text[], ${quotes}::text[]) AS p(source_id, quote)
    )
    SELECT
      p.source_id AS probe_source_id,
      s.id::text AS source_id,
      s.source_kind AS source_kind,
      s.document_id AS document_id,
      s.url AS url,
      s.source_domain AS source_domain,
      s.metadata_json::text AS metadata_json,
      s.normalized_text AS normalized_text,
      s.content_hash AS content_hash,
      (
        SELECT coalesce(
          json_agg(json_build_object('ordinal', q.ordinal, 'text', q.text) ORDER BY q.ordinal),
          '[]'::json
        )
        FROM passages q
        WHERE q.source_id = s.id AND q.text <> ''
      )::text AS passages_json
    FROM probes p
    INNER JOIN sources s
      ON s.id::text = p.source_id
      OR (s.normalized_text IS NOT NULL AND position(p.quote IN s.normalized_text) > 0)
  `;

  for (const row of rows ?? []) {
    const list = byProbe.get(row.probe_source_id) ?? [];
    if (list.some((candidate) => candidate.sourceId === row.source_id)) continue;
    list.push({
      sourceId: row.source_id,
      sourceKind: (row.source_kind ?? '').trim(),
      documentId: row.document_id ?? null,
      url: (row.url ?? '').trim(),
      canonicalDomain: canonicalDomainOf(row.source_domain),
      publishedAt: publicationDateOf(row.metadata_json),
      text: row.normalized_text ?? '',
      contentHash: row.content_hash ?? null,
      passages: passagesOf(row.passages_json),
    });
    byProbe.set(row.probe_source_id, list);
  }
  return byProbe;
}

/** The `ordinal`/`text` slices one row's passages aggregate carries, in order. */
function passagesOf(aggregated: string | null): Array<{ ordinal: number; text: string }> {
  if (aggregated === null || aggregated.trim() === '') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(aggregated) as unknown;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const passages: Array<{ ordinal: number; text: string }> = [];
  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const ordinal = record.ordinal;
    const text = record.text;
    if (typeof ordinal !== 'number' || !Number.isInteger(ordinal)) continue;
    if (typeof text !== 'string') continue;
    passages.push({ ordinal, text });
  }
  return passages;
}

/** The recorded domain, lower-cased and trimmed; null when the row records none. */
function canonicalDomainOf(recorded: string | null): string | null {
  const trimmed = (recorded ?? '').trim().toLowerCase();
  return trimmed === '' ? null : trimmed;
}

/**
 * The publication date a `sources` row records: `publishedAt`, else `published_at`, and
 * only the first non-empty ISO-8601 value either key holds. A row that records none
 * keeps `null`, so the grader applies its own −1 penalty; `retrieved_at` is never
 * substituted for a publication date.
 */
function publicationDateOf(metadataJson: string | null): string | null {
  if (metadataJson === null || metadataJson.trim() === '') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(metadataJson) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  for (const key of ['publishedAt', 'published_at']) {
    const value = record[key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed === '') continue;
    const at = Date.parse(trimmed);
    if (Number.isNaN(at)) continue;
    return new Date(at).toISOString();
  }
  return null;
}

/** True when the url names a host, which is what "the url yields a domain" means here. */
function urlYieldsDomain(url: string): boolean {
  if (url === '') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname !== '';
  } catch {
    return false;
  }
}

/**
 * The document identity a `holocron://document/<id>` url names, or null.
 *
 * The shape is exact: scheme `holocron:`, host `document`, path `/<id>`, no query and
 * no fragment. A bare scheme names nothing, and nothing else in the corpus is an
 * archive identity.
 */
function archiveDocumentIdOf(url: string): string | null {
  if (url === '') return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'holocron:') return null;
  if (parsed.host !== 'document') return null;
  if (parsed.search !== '' || parsed.hash !== '') return null;
  const path = parsed.pathname;
  if (!path.startsWith('/')) return null;
  const id = path.slice(1);
  if (id === '' || id.includes('/')) return null;
  return id;
}

/**
 * The bytes a document's own slices carry, joined the way the chunker sliced them.
 *
 * `chunkDocument()` cuts `maxChars` windows, prefers a whitespace break near the end of
 * a window, and starts the next one `overlapChars` before the previous one ended — so
 * the next slice begins with the tail of what came before, unless that tail was the
 * whole of a short slice. This repeats that rule exactly: append the later slice with
 * its leading overlap dropped when it is longer than the overlap and begins with it,
 * and append it whole otherwise.
 *
 * `null` when the row's non-empty ordinals are not exactly `0..m-1` with `m >= 1`: a
 * hole in a document is a document this stage cannot claim to have read.
 */
export function reconstructArchiveText(
  passages: ReadonlyArray<{ ordinal: number; text: string }>
): string | null {
  const ordered = passages
    .filter((passage) => passage.text !== '')
    .slice()
    .sort((a, b) => a.ordinal - b.ordinal);
  if (ordered.length === 0) return null;
  for (let index = 0; index < ordered.length; index += 1) {
    if (ordered[index]?.ordinal !== index) return null;
  }

  let content = ordered[0]?.text ?? '';
  for (const passage of ordered.slice(1)) {
    const overlap = content.slice(-ARCHIVE_CHUNK_OVERLAP_CHARS);
    content +=
      passage.text.length > overlap.length && passage.text.startsWith(overlap)
        ? passage.text.slice(overlap.length)
        : passage.text;
  }
  return content;
}

/**
 * Attest one archive row from what it records about itself: the identity its url and
 * `document_id` agree on, the bytes its own passages carry, and the digest those bytes
 * must re-compute.
 *
 * The reason names the first thing that failed, in that order. `content_hash` is the
 * only oracle: `writeDocumentCorpus()` wrote it over `<document_id>`, a NUL byte and the
 * document's content, so a reconstruction that guessed wrong cannot produce it — a wrong
 * join can only refuse a row, never admit one.
 */
export function attestArchiveDocument(provenance: CorpusProvenance):
  | {
      attested: {
        sourceId: string;
        documentId: string;
        text: string;
        contentHash: string;
        publishedAt: string | null;
      };
    }
  | { reason: CorpusProvenanceRefusal } {
  const namedByUrl = archiveDocumentIdOf(provenance.url);
  const recorded = provenance.documentId;
  if (namedByUrl === null || recorded === null || recorded !== namedByUrl) {
    return { reason: 'ARCHIVE_IDENTITY_MISSING' };
  }

  const text = reconstructArchiveText(provenance.passages);
  if (text === null) return { reason: 'ARCHIVE_TEXT_UNRECOVERABLE' };

  const contentHash = provenance.contentHash;
  if (contentHash === null || contentHash !== sha256Text(`${recorded}\0${text}`)) {
    return { reason: 'CONTENT_HASH_MISMATCH' };
  }

  return {
    attested: {
      // The document is the source: one document counts once however many rows or
      // passages of it a corpus holds.
      sourceId: recorded,
      documentId: recorded,
      text,
      contentHash,
      publishedAt: provenance.publishedAt,
    },
  };
}

/**
 * The grade an attested archive document earns: the named ceiling minus the grader's
 * own two penalties, clamped to the grader's own range.
 *
 * It reads exactly two things — the length of the bytes the digest bound, and the
 * publication date the row records — and nothing about the document's title, its
 * position in the corpus, its header or a model's opinion of it. A document with no
 * recorded date and at least 500 attested characters grades 3; under 500 it grades 2.
 */
export function gradeAttestedArchive(opts: {
  attestedText: string;
  publishedAt: string | null;
}): number {
  const penalties = (opts.publishedAt === null ? 1 : 0) + (opts.attestedText.length < 500 ? 1 : 0);
  return Math.min(5, Math.max(1, ARCHIVE_ATTESTED_TIER - penalties));
}

/**
 * Pick exactly one provenance row per probe, attest its text, and assert the quote is
 * inside it — or refuse the row by name.
 *
 * Two candidate rows that both carry a resolvable domain and a hash-bound text but name
 * different domains are `AMBIGUOUS_PROVENANCE`: a stage that picked one would be guessing
 * which source the passage came from, and guessing is how a grade outruns its provenance.
 * The same holds when two candidates on one domain both contain the quote: two rows are
 * two sources, and the lower id is no more the passage's origin than the higher one.
 *
 * When the web basis grounds nothing for a probe, the probe's OWN row is offered to the
 * archive basis — never another row, because attestation is a claim about the document
 * the passage came from, and a passage cannot testify for a document it was not cut
 * from. A row whose url names a host keeps its domain-based grade: the owner's decision
 * is that a web-sourced row is graded on where it came from.
 */
export function resolveEvidenceProvenance(opts: {
  probes: ReadonlyArray<CorpusProbe>;
  candidates: ReadonlyMap<string, CorpusProvenance[]>;
  store: ProvenanceStore;
}): CorpusProvenanceResolution {
  const grounded: CorpusGroundedRow[] = [];
  const refused: Array<{ evidenceId: string; reason: CorpusProvenanceRefusal }> = [];

  for (const probe of opts.probes) {
    const candidates = opts.candidates.get(probe.sourceId) ?? [];

    // A row can ground the quote only if its url names a host AND its recorded hash
    // binds its own text. Everything else is not provenance, whatever it calls itself.
    const addressable: CorpusProvenance[] = [];
    let sawDomainUrl = false;
    let sawUnboundText = false;
    for (const candidate of candidates) {
      if (!urlYieldsDomain(candidate.url) || candidate.canonicalDomain === null) continue;
      sawDomainUrl = true;
      if (candidate.text === '' || candidate.contentHash === null) {
        sawUnboundText = true;
        continue;
      }
      if (candidate.contentHash !== sha256Text(candidate.text)) {
        sawUnboundText = true;
        continue;
      }
      addressable.push(candidate);
    }

    if (addressable.length === 0) {
      // ── the archive basis, reached only where the web basis grounds nothing ──
      // The probe's own row, and only when that row names no host: a web row's refusals
      // keep the vocabulary above, and an archive row's bytes are reconstructed from the
      // passages that belong to it.
      const own = candidates.find((candidate) => candidate.sourceId === probe.sourceId);
      if (own !== undefined && !urlYieldsDomain(own.url)) {
        const attested = attestArchiveDocument(own);
        if ('reason' in attested) {
          refused.push({ evidenceId: probe.evidenceId, reason: attested.reason });
          continue;
        }
        const archiveText = attested.attested.text;
        opts.store.attest(archiveText, {
          url: own.url,
          finalUrl: own.url,
          fetchedAt: attested.attested.publishedAt ?? '',
          provider: CORPUS_PROVIDER_LABEL,
          acquisition: 'read',
          webCallId: '',
          byteLength: Buffer.byteLength(archiveText, 'utf8'),
        });
        try {
          assertQuoteAttested({ quote: probe.quote, sourceText: archiveText, store: opts.store });
        } catch {
          refused.push({ evidenceId: probe.evidenceId, reason: 'QUOTE_NOT_ATTESTED' });
          continue;
        }
        grounded.push({
          evidenceId: probe.evidenceId,
          claimId: probe.claimId,
          basis: 'archive',
          // The document identity, so one document's rows are one source to the gate.
          provenance: { ...own, sourceId: attested.attested.documentId },
          quote: probe.quote,
          sourceText: archiveText,
        });
        continue;
      }

      refused.push({
        evidenceId: probe.evidenceId,
        reason: sawDomainUrl || sawUnboundText ? 'CONTENT_HASH_MISMATCH' : 'NO_PROVENANCE',
      });
      continue;
    }

    const domains = new Set(
      addressable.map((candidate) => candidate.canonicalDomain).filter((domain) => domain !== null)
    );
    if (domains.size > 1) {
      refused.push({ evidenceId: probe.evidenceId, reason: 'AMBIGUOUS_PROVENANCE' });
      continue;
    }

    const ordered = [...addressable].sort((a, b) => a.sourceId.localeCompare(b.sourceId));
    // Every row whose attested text holds the quote is a candidate origin. More than one
    // is a guess even on a single domain: two urls are two sources, and the lower id is
    // no more this passage's origin than the higher one.
    const attested = ordered.filter((candidate) => candidate.text.includes(probe.quote));
    if (attested.length > 1) {
      refused.push({ evidenceId: probe.evidenceId, reason: 'AMBIGUOUS_PROVENANCE' });
      continue;
    }
    const chosen = attested[0];
    if (chosen === undefined) {
      refused.push({ evidenceId: probe.evidenceId, reason: 'QUOTE_NOT_ATTESTED' });
      continue;
    }

    const sourceText = chosen.text;
    opts.store.attest(sourceText, {
      url: chosen.url,
      finalUrl: chosen.url,
      fetchedAt: chosen.publishedAt ?? '',
      // The record's acquisition fields describe a web read this stage never makes; the
      // store keys attested text by sha256 only and never reads them, and no
      // `research_web_calls` row exists for a corpus read. `webCallId: ''` says that.
      provider: CORPUS_PROVIDER_LABEL,
      acquisition: 'read',
      webCallId: '',
      byteLength: Buffer.byteLength(sourceText, 'utf8'),
    });

    try {
      assertQuoteAttested({ quote: probe.quote, sourceText, store: opts.store });
    } catch {
      refused.push({ evidenceId: probe.evidenceId, reason: 'QUOTE_NOT_ATTESTED' });
      continue;
    }

    grounded.push({
      evidenceId: probe.evidenceId,
      claimId: probe.claimId,
      basis: 'web',
      provenance: chosen,
      quote: probe.quote,
      sourceText,
    });
  }

  return { grounded, refused };
}

/**
 * The corpus-only search the disconfirmation probe gets: `rrfHybridSearch` over the
 * run's own database, embedding the disconfirm query through the hive's `embed` role
 * under this run id. It answers no web call, so `calls` is empty by construction.
 */
export function createCorpusDisconfirmSearch(opts: {
  databaseUrl: string;
  runId: string;
  embed: EmbedFn;
}): (query: string) => Promise<{ hits: CorpusSearchHit[]; calls: never[] }> {
  return async (query: string) => {
    const sql = createSql(opts.databaseUrl);
    try {
      const db: Db = createDb(sql);
      const found = await rrfHybridSearch(db, sql, {
        query,
        limit: 5,
        embed: opts.embed,
      });
      const hits: CorpusSearchHit[] = found.results.map((hit) => ({
        url: `holocron://source/${hit._id}`,
        title: hit.title ?? '',
        snippet: (hit.content ?? '').slice(0, 240),
        inlineContent: null,
        publishedAt: null,
        httpStatus: null,
        provider: CORPUS_PROVIDER_LABEL,
        costUsd: null,
        webCallId: '',
      }));
      const calls: never[] = [];
      return { hits, calls };
    } finally {
      await sql.end({ timeout: 5 });
    }
  };
}

/** What the stage body hands back: the gate's own input shape, plus what it did. */
export type CorpusGroundingResult = {
  evidence: EvidenceGateInput;
  graded: number;
  refused: number;
  degraded: string | null;
};

/**
 * Grade, score and probe every evidence row of one challenge payload, and hand back the
 * same shape with each row's `grade`, `entailment`, `disconfirmationResolved`, `sourceId`
 * and `independenceGroup` set from what the corpus records. Claims, components and the
 * payload's own floors are returned exactly as they arrived — nothing here sets a floor
 * or decides admission.
 */
export async function gradeCorpusEvidence(opts: {
  evidence: EvidenceGateInput;
  sql: Sql;
  runId: string;
  judge: (prompt: string) => Promise<EntailmentLabel>;
  search: (query: string) => Promise<{ hits: CorpusSearchHit[]; calls: never[] }>;
}): Promise<CorpusGroundingResult> {
  const rows = opts.evidence.evidence ?? [];
  const claimsById = new Map((opts.evidence.claims ?? []).map((claim) => [claim.id, claim]));
  const probes: CorpusProbe[] = rows.map((row) => ({
    evidenceId: row.id,
    claimId: row.claimId,
    sourceId: row.sourceId,
    quote: row.quote,
  }));

  const candidates = await readCorpusProvenance(
    opts.sql,
    probes.map((probe) => ({ sourceId: probe.sourceId, quote: probe.quote }))
  );
  const store = createProvenanceStore();
  const { grounded, refused } = resolveEvidenceProvenance({ probes, candidates, store });

  // ── grade: a web row earns the source tier its own url and domain support, minus its
  //    own recorded penalties; an archive row earns the one named attestation ceiling
  //    minus the same two penalties. No model proposal either way, so the corroboration
  //    bonus has no headroom and the grade never rises above what the source supports.
  const webGrounded = grounded.filter((row) => row.basis === 'web');
  const grades = gradeEvidenceSet(
    webGrounded.map((row) => ({
      sourceId: row.provenance.sourceId,
      canonicalDomain: row.provenance.canonicalDomain ?? '',
      url: row.provenance.url,
      originKey: null,
      publishedAt: row.provenance.publishedAt,
      text: row.provenance.text,
    }))
  );
  const gradeByEvidenceId = new Map<string, number>();
  webGrounded.forEach((row, index) => {
    gradeByEvidenceId.set(row.evidenceId, grades[index]?.grade ?? 1);
  });
  for (const row of grounded) {
    if (row.basis !== 'archive') continue;
    gradeByEvidenceId.set(
      row.evidenceId,
      gradeAttestedArchive({
        attestedText: row.sourceText,
        publishedAt: row.provenance.publishedAt,
      })
    );
  }

  // ── entailment: one judged batch with decoys on. A discarded batch admits nothing.
  const batch =
    grounded.length === 0
      ? { scores: [], discarded: false, degraded: null, admitted: [] }
      : await scoreEntailmentBatch({
          runId: opts.runId,
          items: grounded.map((row) => ({
            id: row.evidenceId,
            claimText: claimsById.get(row.claimId)?.text ?? row.claimId,
            quote: row.quote,
            windowText: buildEntailmentWindow({ sourceText: row.sourceText, quote: row.quote }),
          })),
          judge: opts.judge,
        });
  const entailmentByEvidenceId = new Map<string, number>();
  for (const score of batch.admitted) entailmentByEvidenceId.set(score.id, score.score);

  // ── disconfirmation: one corpus probe per grounded row, and it says only that the
  //    probe completed. A corpus probe that finds nothing still resolved.
  const disconfirmationByEvidenceId = new Map<string, boolean>();
  for (const row of grounded) {
    const probe = await runDisconfirmationProbe({
      runId: opts.runId,
      claimId: row.claimId,
      claimText: claimsById.get(row.claimId)?.text ?? row.claimId,
      search: opts.search,
      store: createMemoryDisconfirmProbeStore(),
    });
    disconfirmationByEvidenceId.set(row.evidenceId, probe.disconfirmationResolved);
  }

  const byEvidenceId = new Map(grounded.map((row) => [row.evidenceId, row]));
  const groundedEvidence = rows.map((row) => {
    const hosted = byEvidenceId.get(row.id);
    if (hosted === undefined) {
      // Refused: the honest floor, and the row's own source kept so the gate's
      // independence count never widens by a source that recorded nothing.
      return { ...row, grade: 1, entailment: 0, disconfirmationResolved: false };
    }
    return {
      ...row,
      grade: gradeByEvidenceId.get(row.id) ?? 1,
      entailment: entailmentByEvidenceId.get(row.id) ?? 0,
      disconfirmationResolved: disconfirmationByEvidenceId.get(row.id) ?? false,
      // The gate counts independence over `sourceId`, so a grounded row is keyed to
      // the row that actually recorded where its text came from.
      sourceId: hosted.provenance.sourceId,
      independenceGroup: hosted.provenance.sourceId,
    };
  });

  return {
    evidence: { ...opts.evidence, evidence: groundedEvidence },
    graded: grounded.length,
    refused: refused.length,
    degraded: batch.degraded,
  };
}
