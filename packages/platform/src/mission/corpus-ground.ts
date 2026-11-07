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
 * One `sources` row that could ground an evidence row, as the corpus records it.
 * `contentHash` is the row's own `content_hash`, and `text` its `normalized_text`.
 */
export type CorpusProvenance = {
  sourceId: string;
  url: string;
  canonicalDomain: string | null;
  publishedAt: string | null;
  text: string;
  contentHash: string | null;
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
  | 'CONTENT_HASH_MISMATCH';

export type CorpusGroundedRow = {
  evidenceId: string;
  claimId: string;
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
  url: string | null;
  source_domain: string | null;
  metadata_json: string | null;
  normalized_text: string | null;
  content_hash: string | null;
};

/**
 * Every `sources` row that could ground each probe, in ONE statement: the probe's own
 * row, plus every row whose `normalized_text` contains the probe's quote.
 *
 * The containment leg is what joins a retrieved passage to the row that recorded where
 * the text came from: `writeDocumentCorpus` writes a `holocron://document/<id>` source
 * with no `normalized_text`, and `importBindingPackSources` writes the same text with a
 * real url, domain and hash — but no passages. Retrieval can only see the first, so the
 * second is found by its content.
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
      s.url AS url,
      s.source_domain AS source_domain,
      s.metadata_json::text AS metadata_json,
      s.normalized_text AS normalized_text,
      s.content_hash AS content_hash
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
      url: (row.url ?? '').trim(),
      canonicalDomain: canonicalDomainOf(row.source_domain),
      publishedAt: publicationDateOf(row.metadata_json),
      text: row.normalized_text ?? '',
      contentHash: row.content_hash ?? null,
    });
    byProbe.set(row.probe_source_id, list);
  }
  return byProbe;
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
 * Pick exactly one provenance row per probe, attest its text, and assert the quote is
 * inside it — or refuse the row by name.
 *
 * Two candidate rows that both carry a resolvable domain and a hash-bound text but name
 * different domains are `AMBIGUOUS_PROVENANCE`: a stage that picked one would be guessing
 * which source the passage came from, and guessing is how a grade outruns its provenance.
 * The same holds when two candidates on one domain both contain the quote: two rows are
 * two sources, and the lower id is no more the passage's origin than the higher one.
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

  // ── grade: the source tier the row's own url and domain earn, minus its own
  //    recorded penalties. No model proposal, so the corroboration bonus has no
  //    headroom and the grade never rises above what the source itself supports.
  const grades = gradeEvidenceSet(
    grounded.map((row) => ({
      sourceId: row.provenance.sourceId,
      canonicalDomain: row.provenance.canonicalDomain ?? '',
      url: row.provenance.url,
      originKey: null,
      publishedAt: row.provenance.publishedAt,
      text: row.provenance.text,
    }))
  );
  const gradeByEvidenceId = new Map<string, number>();
  grounded.forEach((row, index) => {
    gradeByEvidenceId.set(row.evidenceId, grades[index]?.grade ?? 1);
  });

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
