---
system: web
scope: packages/web/**
surface: web
launched_from: packages/web
---

# Web verification system

**Draft — Stage 5 removes this label.**

The web Worker serves two readers. Anyone with a link reads a shared document at `/d/<token>`
without signing in. The operator signs in and works in the Library at `/library`. This system drives
both in a real browser, against a real archive running on the same machine.

Draft, pending Stage 4: `verify/driver` does not exist, so none of the verbs below can be run yet.
Each section says what the verb will do once the driver lands.

## Launch

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver launch`.

It will:

- export the candidate commit to a scratch folder and build the Worker there once, unless a build
  of the same commit is already stored;
- create private state folders and apply both packages' D1 migrations, locally;
- start the archive Worker from the same commit on a free port, and issue keys for the web Worker
  and for two named writers with `bin/holo clients issue … --local`;
- start the built web Worker under local `wrangler dev` on a free port, with the Library pointed at
  the local archive's door and the public page bound to the archive's `PublicReader`;
- set every address in both Workers' configuration to loopback, and pass secrets in a file only its
  owner can read. The archive builds the share links, so its `PUBLIC_DOCS_ORIGIN` must be the web
  Worker's address;
- create the run's one operator account;
- record every process it starts, and refuse to join an instance it did not start unless given
  `--attach`.

The Library and the public page reach the archive in different ways: the Library over HTTP with a
key, the public page through a service binding. The launch must set up both.

## Doctor

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver doctor`.

It will check, without changing anything, that the recorded processes are the ones answering, that
the stored build came from the candidate commit, that the sign-in page loads, that a public page
says it was served from the archive (the `x-holocron-origin` header), and that no configured address
leaves loopback. Each failed check prints a `repair:` line.

## Drive

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver drive`, followed by a feature id from [`features/README.md`](features/README.md).

It will use Playwright's Chromium and act by address, role, label and test id. Documents are put in
place by a writer's MCP client at the archive's door, as an agent would do it. The stranger and the
operator use separate browser contexts, so the stranger never holds a session.

## Evidence

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver evidence`.

It will return the evidence folder and its index. For each action the index holds what the person
did, what the page showed, what a reload or a separate call read back, and the SHA-256 of each
screenshot, page and response captured. Keys, passwords and session cookies are removed from every
capture before it is hashed. Paths that could not be reached are listed with the reason. Cloudflare's
own edge cache and real search results are always among them in a local run.

## Cleanup

Draft, pending Stage 4 (not runnable until `verify/driver` lands). The planned verb is
`verify/driver cleanup`.

It will close the browser, stop only the processes `launch` recorded, remove the private state and
settings files, leave the evidence folder in place, and check that every capture still matches its
recorded hash. It runs after a failure too.

## Helpers

No helpers exist yet.
