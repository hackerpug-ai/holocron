# Web verification failed

Web verification failed at f4ac3b827a2e. The build passed. Five steps passed, two failed and eight lacked the required observations.

Production stays at `005539951e36`. The release request remains pending. All four outcomes remain landed.

## V-5 · The judge found the duplicate-name refusal too vague about who holds the name.

On an isolated preview issue laptop, then request laptop again with different scopes. Compare the refusal with the client inventory before and after.

The command exited 1 with empty stdout. It said “The name laptop is already issued to an existing client.” It confirmed no change and no new secret. The same client ID, scopes and revocation state remained. The judge could identify the holder only in the inventory.

The judge classified this as a product issue. The sprint names the existing client by name and does not require a separate identifier. The refusal includes laptop. Check the wording against LNW-002 before changing the CLI.

## V-6 · The Category menu reports no matches while listing three choices.

Select fulcrum in the signed-in Library, open Category with an empty input and observe the menu when the options appear. Compare the views with and without a category on Orchard.

Both images show fixture, history and research alongside “No matching category.” The 52 writer matches and both direct search IDs agree with the archive.

Both captures show the opening menu. Check whether the contradictory text persists after the animation. The captures establish that it was visible, without establishing its duration.

[Category before assignment](images/choices-unnamed-category.png) · [Category after assignment](images/choices-with-category.png) · [ID comparisons](comparison.json)

## Partial observations

The first preview lost its route during a save. Cloudflare returned error 1042 after three successful readiness checks. On the second preview, the Library displayed both writer names and the legacy label. The laptop comparison row there was seeded separately. On loopback, both original writers remained visible after a real share and withdrawal. The filter showed 52 matching records and both direct searches agreed with the archive by ID. These observations do not establish continuity across the two previews.

S6–S7, S10–S11: No loaded prior snapshot with receipt, original share record, independent home inventory and known answers, or approved circulating and restored links. Synthetic files and private reads do not establish live figure coverage or uninterrupted reads.

S8: The first preview lost routing (Cloudflare 1042). The second used a seeded laptop comparison row. Actual public-to-withdrawn transitions were limited to loopback.

S12–S14: No supervised update, incident or restoration drill, confirmed external alert receiver or approved migration tool fixtures. Disposable Worker and accelerated local observations were partial.

S15: No completed drill to anchor the next-day window and no operator Mac or phone access. First contact was not executed.

## First contact

The operator must check the monitor on their own Mac and confirm the heartbeat on their phone the day after the supervised restoration, after 15:00 UTC. There is no qualifying restoration yet.

## Outcomes

- `oc-links-open-on-cloud-archive` remains landed. Waiting on S6, S7. No open red-hat notes.
- `oc-archive-way-back` remains landed. Waiting on S10, S11. No open red-hat notes.
- `oc-updates-and-trouble` remains landed. Waiting on S12, S13, S14, S15. No open red-hat notes.
- `oc-library-names-writer` remains landed. Failed S8, S9. No open red-hat notes.

No selected holdouts, excluded promises or confirmed pre-existing failures. Writer filtering landed in this range at `98cd2f7a1602`. The baseline lacked that filter. No regression in writer counts was observed.

The candidate contains the missing-category search and kind badge fixes and the withdrawal regression test. The operator still needs the original migration evidence and supervised window. Return V-5 and V-6 to kb-run for independent review and fresh verification.

[Step details](GATE-RESULTS.md) · [Rehearsal and cleanup](rehearsal.md) · [Findings](findings.json)
