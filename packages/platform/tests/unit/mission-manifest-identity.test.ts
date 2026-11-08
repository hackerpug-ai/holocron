/**
 * FIX-GATE-7-1 — a mission template's identity is the repository's, not the release's.
 *
 * The sprint's human gate ran one research topic on `kamino` and the run stopped in
 * 387 ms with
 *
 *   hive: run <id> failed: MISSION_RUNTIME_FAILED: immutable mission template conflict
 *   for evidence-research@1.0.8: persisted row drifted from this compile on fleet_manifest_path
 *
 * because a template's immutable surface recorded `defaultManifestPath()` — an
 * absolute path inside whichever release was running — while the manifest's
 * content, and therefore its hash, was identical. Same commit, same bytes, a
 * different release directory, a "drifted" row.
 *
 * These cases hold the two real strings from that gate run: the value every
 * `mission_template_versions` row on the host holds (read-only, unchanged), and
 * the value the fixed compile records. No database, no host, no model call: the
 * identity is a pure function of the path string.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  defaultManifestPath,
  loadFleetManifest,
  manifestIdentity,
  packageRelativeManifestPath,
  platformPackageRoot,
} from '../../src/fleet/manifest.ts';
import { sha256Hex } from '../../src/mission/canonical-json.ts';
import {
  immutableSurfaceDriftFields,
  type MissionTemplateImmutableSurface,
} from '../../src/mission/repository.ts';

/** The real value every one of `kamino`'s 7 `mission_template_versions` rows holds. */
const PERSISTED_ABSOLUTE_ROW =
  '/home/dev/fulcrum/releases/s03prep-6ab0c83ff/packages/platform/fleet/manifest.json';

/** The value the fixed compile records from the repository's own manifest. */
const COMPILED_RELATIVE_VALUE = 'fleet/manifest.json';

/** The one string both of the above are: the repository's manifest, said once. */
const REPOSITORY_IDENTITY = 'packages/platform/fleet/manifest.json';

/** A manifest the operator pointed at on purpose: outside the repository, compared as given. */
const OUTSIDE_REPOSITORY = '/opt/elsewhere/manifest.json';

/**
 * The immutable surface of `mission_template_versions`, field for field.
 *
 * The gate's journal named exactly one differing field, so every other value
 * here is held equal on both sides and only `fleetManifestPath` moves. The type
 * is the real one from `repository.ts`, so a field added there breaks this file
 * instead of drifting silently.
 */
const SURFACE: MissionTemplateImmutableSurface = {
  dslVersion: '1',
  definitionHash: 'a'.repeat(64),
  definition: { templateKey: 'evidence-research', version: '1.0.8' },
  compiledPlan: [{ stageKey: 'plan', executorRef: 'builtin.research-plan@1' }],
  compilerVersion: '1.0.0',
  registrySnapshotHash: 'b'.repeat(64),
  registrySnapshot: { stages: [], executors: [] },
  outputSchemaRef: 'mission.research.output',
  outputSchemaVersion: 1,
  executorRef: 'evidence-gate',
  schemaRef: 'mission.research.output',
  schemaVersion: 1,
  budgetPolicy: { maxUsd: 1 },
  noCloudFallback: true,
  fleetManifestVersion: '1.0.0',
  fleetManifestPath: COMPILED_RELATIVE_VALUE,
  fleetManifestHash: 'c'.repeat(64),
  fleetManifest: { schemaVersion: '1.0.0' },
  roleResolution: {},
  modelRevisions: {},
};

function surface(overrides: Partial<MissionTemplateImmutableSurface> = {}) {
  return { ...SURFACE, ...overrides };
}

describe('FIX-GATE-7-1 — a mission template identity is the repository’s, not the release’s', () => {
  it('FIX-GATE-7-1-the-same-manifest-in-a-new-release-is-the-same-identity', () => {
    const persistedIdentity = manifestIdentity(PERSISTED_ABSOLUTE_ROW);
    const compiledIdentity = manifestIdentity(COMPILED_RELATIVE_VALUE);
    console.log(
      [
        `persisted row:   ${PERSISTED_ABSOLUTE_ROW}`,
        `                → ${persistedIdentity}`,
        `this compile:    ${COMPILED_RELATIVE_VALUE}`,
        `                → ${compiledIdentity}`,
        `equal: ${persistedIdentity === compiledIdentity}`,
      ].join('\n')
    );

    // The two real values reduce to one identity: the repository's manifest.
    expect(persistedIdentity).toBe(REPOSITORY_IDENTITY);
    expect(compiledIdentity).toBe(REPOSITORY_IDENTITY);
    expect(persistedIdentity === compiledIdentity).toBe(true);

    // A genuine override outside the repository is compared exactly as recorded.
    expect(manifestIdentity(OUTSIDE_REPOSITORY)).toBe(OUTSIDE_REPOSITORY);

    // The drift comparison the registration path runs: no field differs.
    expect(
      immutableSurfaceDriftFields(
        surface({ fleetManifestPath: PERSISTED_ABSOLUTE_ROW }),
        surface({ fleetManifestPath: COMPILED_RELATIVE_VALUE })
      )
    ).toEqual([]);

    // The normalization never turns a real conflict into a silent pass: a
    // different manifest file, or a different filename, still reports the field.
    expect(
      immutableSurfaceDriftFields(
        surface({ fleetManifestPath: PERSISTED_ABSOLUTE_ROW }),
        surface({ fleetManifestPath: OUTSIDE_REPOSITORY })
      )
    ).toEqual(['fleet_manifest_path']);
    expect(
      immutableSurfaceDriftFields(
        surface({ fleetManifestPath: COMPILED_RELATIVE_VALUE }),
        surface({ fleetManifestPath: 'fleet/manifest.other.json' })
      )
    ).toEqual(['fleet_manifest_path']);

    // Every other field keeps its exact comparison; the path's rule is the only one.
    expect(
      immutableSurfaceDriftFields(
        surface({ fleetManifestPath: PERSISTED_ABSOLUTE_ROW }),
        surface({ fleetManifestPath: COMPILED_RELATIVE_VALUE, compilerVersion: '2.0.0' })
      )
    ).toEqual(['compiler_version']);
  });

  it('FIX-GATE-7-1-the-compile-records-a-release-independent-path', () => {
    const releaseManifestPath =
      '/home/dev/fulcrum/releases/1ab1e97cf-u1/packages/platform/fleet/manifest.json';

    // The release's own absolute path loses its release and keeps its meaning.
    const recordedRelease = packageRelativeManifestPath(releaseManifestPath);
    expect(recordedRelease).toBe(COMPILED_RELATIVE_VALUE);
    expect(recordedRelease.startsWith('/')).toBe(false);
    expect(recordedRelease).not.toContain('releases/');

    // So does the repository's own absolute path — no absolute prefix, no release
    // id, no leading slash.
    const localManifestPath = defaultManifestPath();
    const recordedLocal = packageRelativeManifestPath(localManifestPath);
    expect(recordedLocal).toBe(COMPILED_RELATIVE_VALUE);
    expect(recordedLocal.startsWith('/')).toBe(false);
    expect(recordedLocal).not.toContain('releases/');
    expect(recordedLocal).not.toContain('1ab1e97cf');

    // The loader still opens the real absolute file: the compile only records the identity.
    expect(localManifestPath.startsWith('/')).toBe(true);
    expect(localManifestPath).toBe(join(platformPackageRoot(), 'fleet', 'manifest.json'));

    // A genuine override outside the repository is recorded as given.
    expect(packageRelativeManifestPath(OUTSIDE_REPOSITORY)).toBe(OUTSIDE_REPOSITORY);

    // The hash is taken over the manifest's content, so it does not move when the
    // same file is read through a different path — the same manifest in a new release.
    const manifest = loadFleetManifest(localManifestPath);
    const hash = sha256Hex(manifest);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const sameFileOtherPath = `${platformPackageRoot()}/./fleet/manifest.json`;
    expect(sameFileOtherPath).not.toBe(localManifestPath);
    expect(sha256Hex(loadFleetManifest(sameFileOtherPath))).toBe(hash);

    // And the identity of the file this compile reads is the identity the host's
    // persisted absolute paths already carry: nothing to migrate, nothing rewritten.
    expect(manifestIdentity(localManifestPath)).toBe(manifestIdentity(PERSISTED_ABSOLUTE_ROW));
  });
});
