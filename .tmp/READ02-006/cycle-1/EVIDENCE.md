# READ02-006 — TDD evidence (cycle 1)

Binding verify: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit` against the built vinext Worker.

## RED (`.tmp/READ02-006/cycle-1/red/run.log`)

Built Worker against the pre-DESIGN-005 light provenance token
(`--paper-ink-muted: #5a6170`), run the spec, and the provenance-contrast
assertion fails for the RIGHT reason:

```
Error: provenance contrast must be 7:1 or better (measured 6.22:1)
```

This is the RED that proves the AC-2 assertion can fail: the old muted ink
measures 6.22:1 on `--paper` and the assertion (>= 7:1) rejects it. The token
was restored (`#4f5563`) immediately after — `git diff packages/web/styles/tokens.css` is empty.

## GREEN (`.tmp/READ02-006/cycle-1/green/run.log`)

Built Worker against the current (DESIGN-005-landed) tokens:

```
colour-scheme light surface_luminance=1.0000 prose_contrast=17.96:1 provenance_contrast=7.47:1  ✓
colour-scheme dark surface_luminance=0.0043                                                       ✓
colour-scheme planted-hints surface_luminance=1.0000                                             ✓
```

3 passed, 1 failed.

## Blocker (the 1 failed test)

`no-preference resolves to the same light surface` fails with
`measured 0.0043` (dark). WebKit (the required `--project=webkit`) maps
`page.emulateMedia({ colorScheme: null })` (and `"no-preference"`) to
`prefers-color-scheme: dark` on this dark-mode system, so the page follows the
OS into dark — contradicting the task's AC-1 claim that "no-preference renders
a light surface (> 0.85)". Chromium maps the same emulation to light; the
engines disagree. This is a design/task assumption, not an implementer fix.

## Surface policy

```
python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/colour-scheme.spec.ts --policy .spec/e2e-policy/surface.json --governed
  -> surface_ok=true
python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/colour-scheme.spec.ts --policy .spec/e2e-policy/coldboot.json --governed
  -> coldboot_ok=true
```
