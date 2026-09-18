#!/bin/bash
set -euo pipefail
# Non-interactive ssh PATH omits /usr/local/bin, where docker AND
# docker-credential-desktop live — without it the build's credential helper
# lookup fails ("executable file not found in $PATH").
export PATH="/usr/local/bin:$PATH"
REL="/Users/holocron/Projects/holocron/.tmp/releases/00e7d5951e80439cff7ce985fdc9cf325a6de81b"
cd "$REL/src"
export HOLO_OCI_REGISTRY=localhost:5000
export HOLO_PREVIOUS_PLATFORM_IMAGE="localhost:5000/holocron-platform@sha256:77a8b02053df1262b8d43ab45c98acdede7c5ec53cd2faf122fee37acdeda7a3"
export SOURCE_REVISION=00e7d5951e80439cff7ce985fdc9cf325a6de81b
export OUT_DIR="$REL/out"
export ASSUME_CLEAN_ARCHIVE=1
export BUILDKIT_PROGRESS=plain
/Users/holocron/.bun/bin/bun -e '
  import { spawnSync } from "node:child_process";
  import { stageExactRelease } from "./packages/platform/src/deploy/production-release.ts";
  // The default runner has no maxBuffer headroom: a real (non-cached) docker
  // build emits more BuildKit progress than bun spawnSync'"'"'s 1MiB default,
  // which kills the child (exit null). 1GiB + plain progress fixes that.
  const runner = (command, args, cwd, env = process.env) => {
    const result = spawnSync(command, args, {
      cwd, encoding: "utf8", env, maxBuffer: 1024 * 1024 * 1024,
    });
    return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  };
  const manifest = stageExactRelease({
    sourceRevision: process.env.SOURCE_REVISION!,
    outDir: process.env.OUT_DIR!,
    registry: process.env.HOLO_OCI_REGISTRY,
    previousImage: process.env.HOLO_PREVIOUS_PLATFORM_IMAGE,
    cwd: process.cwd(),
    assumeCleanArchive: true,
    runner,
  });
  process.stdout.write(JSON.stringify({ ok: true, action: "stage-holocron-release", manifest }, null, 2) + "\n");
'
