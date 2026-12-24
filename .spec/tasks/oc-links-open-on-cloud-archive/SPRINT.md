---
sprint_id: oc-links-open-on-cloud-archive
source_outcome: oc-links-open-on-cloud-archive
source_state: .spec/state.json
planned_from_source_sha: 7673178d31c3921846b8a8251d64bc984a641b9bd46bd361471128f2a760a276
source_revision: 3121
planned_at: 2026-12-23T23:28:00Z
base_branch: main
x-implementation-protocol: kb-implementation/v1
---

# Sprint: Every circulating link opens on the cloud archive before readers are sent there

> Rendered from this outcome's task records by `outcome_state.py export-sprint`. Do not edit by hand: change the
> plan with `/kb-outcome-tasks-plan` and render again.

## Overview

**Question:** Does every circulating share link open on the cloud archive before readers are sent there — its own document and figure bytes at the same address, and withdrawn links the withdrawn page — as a stranger would see it?

### Outcome Acceptance Criteria (`UC-MIGR-02`)

Before readers are sent there, every circulating link — live and withdrawn — is checked on the new archive, figures included, with a phone sample as a stranger would see it. Covers FR-23.

- **AC-1:** Operator can open the full list of public links before the switch, so the set to check is known
- **AC-2:** Operator can open every circulating share link on the new archive and see its document, with its figures, at the same address
- **AC-3:** Operator can confirm that links withdrawn before the move still show the withdrawn page

### In Scope

- A non-production reader bound to the snapshot-loaded rehearsal archive: a `holocron-web` deployment on its own address, never `docs.holocrnlib.com`, deployed under the owner's Cloudflare authorization, which the runner machine carries (owner, 2026-11-16, q-oc-circ-cf-auth: "Yes — the runner machine carries my Cloudflare authorization"). Today `packages/web/wrangler.jsonc` declares no environment beyond production and the reader reads only `ORIGIN_BASE_URL` (the home device).
- The public reader ported to the cloud archive: on that reader, `/d/<token>` and its token-gated figure route `/d/<token>/assets/<id>` read the document from the archive's D1 share state and each figure's bytes from its R2 object through the archive Worker, which stays the sole owner of its D1 and R2; figure bytes are streamed, not buffered. Production `docs.holocrnlib.com` keeps reading the device tunnel unchanged until the switch.
- One response header naming which origin answered each `/d/<token>` request (for example `x-holocron-origin: archive`), so a check can tell from outside which side served a link.
- The operator's list of every public link, read from the archive's own share state, each listed once with its title and `live` or `withdrawn`, so the set to check is known before the switch; no such command exists today (UC-MIGR-02 AC-1).
- A link check of every circulating token on the cloud-served reader against `docs.holocrnlib.com` by content — the document and the sha256 of each figure's bytes — that counts a withdrawn token as the withdrawn page (not `missing`), reports oversize bodies on their own line, refuses a baseline that is the same server (`BASELINE_SAME_SERVER`), names every mismatched token and exits 1 on any; it only reads and changes nothing on either side. Today `holo reader:verify-circulating-tokens` counts a withdrawn token as `missing`, records no figure checksum and refuses when both readers stamp only `x-holocron-cache` (UC-MIGR-02 AC-2, AC-3).
- A withdrawn token and a never-minted token answer the same calm withdrawn page with status `404`, the same body bytes and the same `cache-control`, and neither is stored as a document cache entry (owner, 2026-11-16, q-oc-circ-gate-status-wording: "404 with the calm withdrawn page — fix step 7's wording").
- The withdrawn link the check opens is the kept-token private row (`share_token` present, `is_public = 0`), the shape oc-move-known-worked's gate makes when it turns one carried link private on the rehearsal archive (owner, 2026-11-16, q-oc-circ-withdrawn-shape: "Yes, that shape; the move rehearsal's gate already turns one carried link private before the walk"). That gate restores the link afterwards, so if no such row is on the rehearsal archive when the walk runs, the check makes one the same way first.
- The link check opens the share link oc-move-known-worked's run manager makes at the production agent door before that outcome's gate takes the production snapshot, recorded in `~/holocron-move-share.json` and carried, still live, onto the rehearsal archive (owner, 2026-12-09: "move-known-worked makes it" and "No extra stop of production"). This outcome makes no share, takes no production snapshot of its own and stops nothing in production: if the rehearsal archive does not carry the recorded link when the walk runs, the check stops and names it. While the old system holds no document with a figure the public reader serves (0 `document_assets` rows on 2026-12-09), that link is a document without figures (owner, 2026-12-09: "Share a document without figures"): it proves the link carries over and nothing about figures, so this outcome's planner brings the owner the figure half (UC-MIGR-02 AC-2's "with its figures") when this outcome is picked.
- A sample of figure-bearing and plain links opened as a stranger would: a private desktop browser window with no sign-in. The owner answered the phone questions "phone is deprocated" (q-oc-circ-gate-phone-slots) and "phone is out of scope" (q-oc-circ-second-share) on 2026-11-16, and on 2026-12-09 moved UC-MIGR-02 AC-4 out of scope ("Move it out of scope (Recommended)"), so the gate asks for no phone step.
- Planned fresh against today's code (owner, 2026-12-09: "Start fresh on new route"): the gate steps and a few tasks at a time are written when this outcome is picked; the ten CIR- tasks of oc-circulating-links-open stay in that record and never run.

### Out of Scope

- Sending readers to the cloud archive: pointing `docs.holocrnlib.com` at it and flipping serving authority — The switch is its own question; this outcome only proves every link opens there first. The owner holds the switch for Fulcrum (2026-12-09: "Hold the switch for Fulcrum"). (moved to oc-switch-never-breaks-links)
- The share link being sent to anyone — The owner chose 'Claude picks and shares' on 2026-11-12: the link is sent to nobody; the owner can withdraw it after the move. The share exists only so the link check has a real carried share link to check.
- A second figure-bearing document shared so that a phone sample holds two figure-bearing links — The owner answered "phone is out of scope" to that contingency on 2026-11-16 (q-oc-circ-second-share); one shared document is all this outcome makes.
- Checking that a link shared before the split keeps answering while the way back and the abandonment run — It is the way back's own check, run on this outcome's reader (2026-11-22 answer to q-oc-way-back-reader-prerequisite, under the owner's standing instruction sid-002). (moved to oc-archive-way-back)
- Opening a sample of the links from a phone browser (UC-MIGR-02 AC-4: "Operator can open a sample of the links from a phone browser, as a stranger would") — The owner moved it out of scope on 2026-12-09 ("Move it out of scope (Recommended)"), matching the answers of 2026-11-16 ("phone is deprocated", "phone is out of scope"). The stranger's view is still checked, in a private desktop browser with no sign-in.
- Sharing a document at the production agent door before the production snapshot — The owner moved it on 2026-12-09: "Before its gate takes the production snapshot, move-known-worked's run manager makes the share: it picks the document, sends the link to nobody, and tells you which one. No extra stop of production." (moved to oc-move-known-worked)
- Reloading the rehearsal archive from a fresh production snapshot, in a scheduler-stop window of its own, when the archive was loaded before the share — The share is now made before the move's own snapshot, so the rehearsal archive already carries it, and the owner asked for no extra stop of production (2026-12-09: "No extra stop of production").

## Tasks

| ID | Title | Agent | Points | Wave |
|---|---|---|---|---|
| LOC-001 | [Let a bound reader open shared documents and figures from the archive Worker](TASK-LOC-001.md) | cloudflare-workers-implementer | 5 | A |
| LOC-002 | [Add the rehearsal reader's environment and a deploy command that refuses a wrong target](TASK-LOC-002.md) | cloudflare-workers-implementer | 3 | A |
| LOC-003 | [Keep the withdrawn page out of the archive-backed reader's cache](TASK-LOC-003.md) | cloudflare-workers-implementer | 3 | B |
| LOC-004 | [Make two archive tests expect the tools the archive really lists](TASK-LOC-004.md) | cloudflare-workers-implementer | 1 | A |
| LOC-005 | [Let the withdrawal test suite run against a reader bound to the archive](TASK-LOC-005.md) | cloudflare-workers-implementer | 1 | C |
| LOC-006 | [Read the archive auth test's tool list without adding a type error](TASK-LOC-006.md) | cloudflare-workers-implementer | 1 | A |
| LRD-001 | [Open shared links, figures and preview images from the archive on a reader bound to it](TASK-LRD-001.md) | nextjs-implementer | 5 | C |
| LNK-001 | [List every public link on a cloud archive, live and withdrawn, with `holo links list`](TASK-LNK-001.md) | mastra-implementer | 3 | A |
| LNK-002 | [Check every public link on the cloud-served reader against docs.holocrnlib.com with `holo links check`](TASK-LNK-002.md) | mastra-implementer | 8 | B |

## Dependencies

- **LOC-001** depends on: none
- **LOC-002** depends on: none
- **LOC-003** depends on: LOC-002
- **LOC-004** depends on: none
- **LOC-005** depends on: LOC-003
- **LOC-006** depends on: none
- **LRD-001** depends on: LOC-001, LOC-002, LOC-003
- **LNK-001** depends on: none
- **LNK-002** depends on: LNK-001

## Product verification

Independent verification plans journeys after landing. Preserve all owner restrictions in the source plan.

## Task Detail Files

- [TASK-LOC-001.md](TASK-LOC-001.md)
- [TASK-LOC-002.md](TASK-LOC-002.md)
- [TASK-LOC-003.md](TASK-LOC-003.md)
- [TASK-LOC-004.md](TASK-LOC-004.md)
- [TASK-LOC-005.md](TASK-LOC-005.md)
- [TASK-LOC-006.md](TASK-LOC-006.md)
- [TASK-LRD-001.md](TASK-LRD-001.md)
- [TASK-LNK-001.md](TASK-LNK-001.md)
- [TASK-LNK-002.md](TASK-LNK-002.md)
