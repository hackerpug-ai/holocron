/**
 * PLAT-007 — the pinned gate heading for the `share-e2e-long` fixture
 * (`e2e-long-form-edge-inference-cost-curves.md`), named by the sprint gate
 * and the locked UC-READ-04 scenario. Both slug algorithms (origin
 * `slugifyText` in `src/http/article.ts`, web `slugify` in
 * `DocumentBody.tsx`) map this text to the same slug, so a fixture edit that
 * silently renames the heading cannot drift the gate out from under itself.
 */
export const E2E_LONG_FORM_GATE_HEADING = 'Latency under batch load';
export const E2E_LONG_FORM_GATE_HEADING_SLUG = 'latency-under-batch-load';
