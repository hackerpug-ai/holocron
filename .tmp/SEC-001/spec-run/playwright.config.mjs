import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "../../../.e2e/web",
  retries: 0,
  outputDir: "../../../.tmp/SEC-001/spec-run/results",
  use: {
    baseURL: process.env.SPEC_BASE_URL ?? "http://127.0.0.1:14181",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["iPhone 14"], colorScheme: "light" } },
  ],
});
