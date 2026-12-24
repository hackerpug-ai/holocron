---
system: archive
scope: packages/archive/**
surface: MCP
launched_from: packages/archive
---

# Archive verification system

**Draft — Stage 5 removes this label.**

The archive is the Cloudflare Worker that agents reach through its MCP door at `/mcp`. This system
drives that door with a real MCP client. Shared documents are read through the `PublicReader`
service binding, the same way the web reader gets them.

Draft, pending Stage 4: `verify/driver` does not exist, so none of the verbs below can be run yet.
Each section says what the verb will do once the driver lands.

## Launch

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver launch`.

It will:

- export the candidate commit to a scratch folder, so later edits in the checkout cannot reach the
  running build;
- create a private state folder and apply the D1 migrations in `migrations/` to it, locally;
- start the archive Worker under local `wrangler dev` on a free port, with `DOOR_MODE` set to
  `live` and both public addresses, `DOOR_URL` and `PUBLIC_DOCS_ORIGIN`, set to loopback;
- start a small caller Worker owned by this folder, whose only job is to hold a service binding to
  `PublicReader`;
- issue the client keys the features need with `bin/holo clients issue … --local`, and keep them in
  a private file outside the evidence folder;
- record every process it starts, and refuse to join an instance it did not start unless given
  `--attach`.

`wrangler dev` defaults to port 8791 for this package, and the package's own test harness uses that
port and stops whatever it last started there. The driver must not use 8791.

## Doctor

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver doctor`.

It will check, without changing anything, that the recorded processes are the ones answering, that
the running build came from the candidate commit, that the door completes an MCP handshake for an
issued key, that the caller Worker reaches `PublicReader`, and that no address in the
running configuration leaves loopback. Each failed check prints a `repair:` line.

## Drive

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver drive`, followed by a feature id from [`features/README.md`](features/README.md).

It will send each action through the official MCP SDK client over Streamable HTTP, one tool call for
each user action, using the tool names listed in the feature file. Client keys are issued and
revoked with the operator command `bin/holo clients … --local`. Nothing is written to D1 or R2
directly.

## Evidence

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver evidence`.

It will return the evidence folder and its index. For each action the index holds the request sent,
the reply, the value read back by a separate call, and the SHA-256 of each captured payload. Client
keys are removed from every capture before it is hashed. Paths that could not be reached are listed
with the reason. Meaning-based search is always one of them locally: it needs Workers AI and
Vectorize, and Vectorize has no local simulator.

## Cleanup

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver cleanup`.

It will stop only the processes `launch` recorded, remove the private state folder and the key file,
leave the evidence folder in place, and check that every capture still matches its recorded hash. It
runs after a failure too.

## Helpers

No helpers exist yet. Stage 4 is expected to add the caller Worker for `PublicReader`.
