# packages/monitor/verify: the monitor verification system

[`system.md`](./system.md) says how the system is launched and driven. Its
proof on a local instance is in [`create-record.json`](./create-record.json).

The rules below are copied from `docs/PRODUCT-VERIFICATION-STANDARD.md` §9 in the brain
repository. This repository has no `lib/brain`, so read `lib/brain` in them as
`$HOME/Projects/brain`.

## Review rules

- **No expected values.** Refuse a change that puts an expected value, quoted expected reply, or
  result field (`expected`, `last_proven`, `readiness`) in a feature file. Why: feature files
  describe how to reach and drive a feature; expected values come from the task or gate words, and
  results belong in run records. Check: read every diff under `features/` and run
  `python3 lib/brain/tools/product-verification/check_shape.py <verify-dir>`.
- **Keep gotchas and journey steps.** Refuse a change that removes or weakens a gotcha in a feature
  file or a step in `journeys.md` without a linked finding explaining why it no longer applies.
  Why: removing a gotcha or weakening a journey hides regressions and violates defensive upserting.
  Check: read every deletion or softening in `features/` and `journeys.md` for a linked finding.
- **Entry points move with code.** Refuse a change that edits `entry_points` in a feature file
  without changing the source code those paths name in the same commit, except for initial feature
  maps produced by `create` (which name existing source files without changing them). Why:
  `entry_points` changes only together with the code it names, keeping feature maps tied to real
  code changes so verifier matching cannot drift. Check: compare `entry_points` edits against the
  commit's changed source files, or verify initial `create` provenance for new maps.
- **Recipes never grade.** Refuse a change that adds pass/fail verdicts, expected-value assertions,
  or grading branches to a recipe file. Why: a recipe performs user actions and captures literal
  evidence; grading belongs to the verifier against task or gate words. Check: read every recipe
  diff for assertions, verdicts, or grading logic.
- **State why for standalone verify edits.** Refuse a change under this folder that touches no
  covered product code and links no finding without stating why the edit is needed. Why: defensive
  upserting ties verification edits to product changes or findings so silent weakening cannot slip
  in. Check: confirm the diff touches covered code, links a finding, or states its reason.
