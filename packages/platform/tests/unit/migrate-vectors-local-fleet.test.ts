/**
 * MOVE-014 — destination-only vector verdict precedence, `formatMadeByLine`
 * formatting, and static absence of Postgres/local-fleet references in
 * `reembed.ts`.
 *
 * UNIT_TEST_JUSTIFIED: `vectorVerdict` and `formatMadeByLine` are pure
 * functions — no I/O, no state. Real local-D1 provenance queries are exercised
 * by `FIX-RH-02-LOCAL` in `packages/platform/tests/integration/migrate/load-reembed.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import * as reembedModule from '../../src/migrate/load/reembed.ts';
import { MIGRATE_EXIT } from '../../src/migrate/source.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REEMBED_SOURCE_PATH = resolve(HERE, '../../src/migrate/load/reembed.ts');
const SPACE_ID = 'cf-bge-large-en-v1.5';

function provenance(
  overrides: Partial<reembedModule.EmbeddingProvenance> = {}
): reembedModule.EmbeddingProvenance {
  const documents = overrides.documents ?? 1_886;
  const embeddedDocuments = overrides.embeddedDocuments ?? documents;
  return {
    documents,
    embeddedDocuments,
    incompleteJobs: 0,
    otherSpaceDocuments: 0,
    otherSpaceJobs: 0,
    otherSpaces: [],
    unattributedCompleteJobs: 0,
    jobsBySpace: documents > 0 ? { [SPACE_ID]: embeddedDocuments } : {},
    ...overrides,
  };
}

describe('vectorVerdict — destination-only provenance precedence and made-by formatting', () => {
  it('is complete and exits 0 when settled, IDs match, namespace is set, and all documents are embedded in the pinned space', () => {
    const verdict = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance(),
      namespace: 'ns-rehearsal',
      settled: true,
    });

    expect(verdict.complete).toBe(true);
    expect(verdict.exitCode).toBe(MIGRATE_EXIT.ok);
    expect(verdict.exitCode).toBe(0);
    expect(verdict.reason).toBeNull();
    expect(verdict.unsettledLine).toBeNull();
  });

  it('enforces exact failure precedence: index_unsettled > missing_vectors > extra_vectors > embedding_space_mismatch > embedding_jobs_incomplete > missing_namespace', () => {
    const brokenProvenance = provenance({
      documents: 40,
      embeddedDocuments: 39,
      incompleteJobs: 1,
      otherSpaceDocuments: 1,
      otherSpaceJobs: 1,
      otherSpaces: ['openai-text-embedding-3-small'],
      unattributedCompleteJobs: 1,
    });

    // 1. index_unsettled beats everything
    const unsettled = reembedModule.vectorVerdict({
      missing: 1,
      extra: 1,
      provenance: brokenProvenance,
      namespace: null,
      settled: false,
      settledAfterMs: 300_000,
    });
    expect(unsettled.complete).toBe(false);
    expect(unsettled.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(unsettled.reason).toBe('index_unsettled');

    // 2. missing_vectors beats extra_vectors, space mismatch, incomplete jobs, missing namespace
    const missing = reembedModule.vectorVerdict({
      missing: 1,
      extra: 1,
      provenance: brokenProvenance,
      namespace: null,
      settled: true,
    });
    expect(missing.complete).toBe(false);
    expect(missing.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(missing.reason).toBe('missing_vectors');

    // 3. extra_vectors beats space mismatch, incomplete jobs, missing namespace
    const extra = reembedModule.vectorVerdict({
      missing: 0,
      extra: 1,
      provenance: brokenProvenance,
      namespace: null,
      settled: true,
    });
    expect(extra.complete).toBe(false);
    expect(extra.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(extra.reason).toBe('extra_vectors');

    // 4a. embedding_space_mismatch (otherSpaceJobs) beats incomplete jobs and missing namespace
    const otherSpace = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({
        documents: 40,
        embeddedDocuments: 39,
        incompleteJobs: 1,
        otherSpaceDocuments: 1,
        otherSpaceJobs: 1,
        otherSpaces: ['openai-text-embedding-3-small'],
      }),
      namespace: null,
      settled: true,
    });
    expect(otherSpace.complete).toBe(false);
    expect(otherSpace.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(otherSpace.reason).toBe('embedding_space_mismatch');

    // 4b. embedding_space_mismatch (unattributedCompleteJobs) beats incomplete jobs and missing namespace
    const unattributed = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({
        documents: 40,
        embeddedDocuments: 39,
        incompleteJobs: 1,
        unattributedCompleteJobs: 1,
      }),
      namespace: null,
      settled: true,
    });
    expect(unattributed.complete).toBe(false);
    expect(unattributed.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(unattributed.reason).toBe('embedding_space_mismatch');

    // 5a. embedding_jobs_incomplete (partial docs) beats missing namespace
    const partialDocs = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({ documents: 40, embeddedDocuments: 39, incompleteJobs: 0 }),
      namespace: null,
      settled: true,
    });
    expect(partialDocs.complete).toBe(false);
    expect(partialDocs.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(partialDocs.reason).toBe('embedding_jobs_incomplete');

    // 5b. embedding_jobs_incomplete (incompleteJobs > 0) beats missing namespace
    const incompleteJobs = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({ documents: 40, embeddedDocuments: 40, incompleteJobs: 1 }),
      namespace: null,
      settled: true,
    });
    expect(incompleteJobs.complete).toBe(false);
    expect(incompleteJobs.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(incompleteJobs.reason).toBe('embedding_jobs_incomplete');

    // 5c. embedding_jobs_incomplete (0 documents) beats missing namespace
    const emptyArchive = reembedModule.vectorVerdict({
      missing: 0,
      extra: 0,
      provenance: provenance({ documents: 0, embeddedDocuments: 0 }),
      namespace: null,
      settled: true,
    });
    expect(emptyArchive.complete).toBe(false);
    expect(emptyArchive.exitCode).toBe(MIGRATE_EXIT.notDone);
    expect(emptyArchive.reason).toBe('embedding_jobs_incomplete');

    // 6. missing_namespace when everything else is clean
    for (const namespace of [null, '', '   ']) {
      const noNs = reembedModule.vectorVerdict({
        missing: 0,
        extra: 0,
        provenance: provenance({ documents: 40, embeddedDocuments: 40 }),
        namespace,
        settled: true,
      });
      expect(noNs.complete).toBe(false);
      expect(noNs.exitCode).toBe(MIGRATE_EXIT.notDone);
      expect(noNs.reason).toBe('missing_namespace');
    }
  });

  it('formats made by with comma-grouped 1,886 of 1,886 and refuses none-in-any-other on every negative control', () => {
    expect(reembedModule.formatMadeByLine(SPACE_ID, provenance({ documents: 1_886 }))).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 1,886 of 1,886 documents embedded in that space, none in any other'
    );
    expect(reembedModule.formatMadeByLine(SPACE_ID, provenance({ documents: 40 }))).toBe(
      'made by: cf-bge-large-en-v1.5 (Workers AI) — 40 of 40 documents embedded in that space, none in any other'
    );

    const foreignLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({
        documents: 40,
        embeddedDocuments: 39,
        otherSpaceDocuments: 1,
        otherSpaceJobs: 1,
        otherSpaces: ['openai-text-embedding-3-small'],
      })
    );
    expect(foreignLine).toContain('openai-text-embedding-3-small');
    expect(foreignLine).not.toContain('none in any other');
    expect(foreignLine).not.toContain('local-fleet');

    const unattributedLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({
        documents: 40,
        embeddedDocuments: 39,
        unattributedCompleteJobs: 1,
      })
    );
    expect(unattributedLine).toMatch(/unattributed|NULL/i);
    expect(unattributedLine).not.toContain('none in any other');

    const partialLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({ documents: 40, embeddedDocuments: 39, incompleteJobs: 1 })
    );
    expect(partialLine).toContain('39 of 40 documents embedded in that space');
    expect(partialLine).not.toContain('none in any other');

    const emptyLine = reembedModule.formatMadeByLine(
      SPACE_ID,
      provenance({ documents: 0, embeddedDocuments: 0 })
    );
    expect(emptyLine).toContain('0 of 0 documents embedded in that space');
    expect(emptyLine).not.toContain('none in any other');
  });

  it('keeps reembed.ts statically free of postgres, resolveDatabaseUrl, inference_telemetry, and DATABASE_URL', () => {
    const source = readFileSync(REEMBED_SOURCE_PATH, 'utf8');
    const forbidden = /\b(?:postgres|resolveDatabaseUrl|inference_telemetry|DATABASE_URL)\b/;
    const matches = source
      .split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => forbidden.test(line));
    expect(
      matches,
      `${join('packages/platform/src/migrate/load/reembed.ts')} must not reference Postgres or local-fleet telemetry`
    ).toEqual([]);
  });
});
