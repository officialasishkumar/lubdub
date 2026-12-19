import { defineConfig } from "@playwright/test";

// The end-to-end tests run the built app with no model configured, so they prove that every
// screen works on the built-in composer alone.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:8799", viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", channel: process.env.PW_CHANNEL || undefined },
  webServer: { command: "npm run build && PORT=8799 LUBDUB_NO_MODEL=1 LUBDUB_NO_VOICE=1 npm run start", url: "http://localhost:8799/api/health", reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
