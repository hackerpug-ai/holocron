// FIX-EDGE-005-2 mechanical proof: APIResponse.status is a METHOD on Playwright's
// APIResponse; the property-style read used to hand the assertion '[Function status]'.
// Real request against the real held harness — no mocks.
import { request as pwRequest } from "@playwright/test";

const ctx = await pwRequest.newContext({
  extraHTTPHeaders: {
    "user-agent": "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    accept: "text/html",
    "x-forwarded-proto": "javascript",
  },
});
const response = await ctx.get(`${process.env.E2E_BASE_URL}/d/share-e2e-figures`, { maxRedirects: 0 });
const record = {
  url: response.url(),
  typeof_dot_status: typeof response.status,
  property_read_stringified: String(response.status),
  method_call_result: response.status(),
  typeof_text: typeof response.text,
  typeof_headers: typeof response.headers,
};
console.log(JSON.stringify(record, null, 2));
await ctx.dispose();
