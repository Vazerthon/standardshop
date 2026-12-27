import { defineConfig, devices } from "@playwright/test";

// By number, as InstantDB adds a developer button to the page on "localhost"
const URL = "http://127.0.0.1:4319/standardshop/";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A retry in CI stops a slow runner blocking a release. The report still marks the test as flaky.
  retries: process.env.CI ? 1 : 0,
  timeout: 20_000,
  expect: { timeout: 4_000 },
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    ...devices["Pixel 7"],
    baseURL: URL,
    locale: "en-GB",
    timezoneId: "Europe/London",
    actionTimeout: 4_000,
    trace: "retain-on-failure",
    launchOptions: {
      // Set this to use an installed Chromium instead of the one Playwright downloads
      executablePath: process.env.CHROMIUM_PATH,
      args: [
        // Tests must never reach the live database, so only this computer can be found
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
        "--no-proxy-server",
      ],
    },
  },
  // Tests run against the production build, the same thing that gets deployed
  webServer: {
    command:
      "npm run build && npm run preview -- --host 127.0.0.1 --port 4319 --strictPort",
    url: URL,
    reuseExistingServer: false,
  },
});
