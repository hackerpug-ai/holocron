import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "../../../.e2e/web",
  retries: 0,
  outputDir: "../../../.tmp/SEC-001/spec-run/results-red",
  use: {
    baseURL: "http://127.0.0.1:14198",
    trace: "off",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
});
