import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  use: {
    baseURL: "http://localhost:3000",
    screenshot: "only-on-failure",
    // A Chromium already on the machine, when `npx playwright install` is not possible.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: { command: "npm run build && npm start", url: "http://localhost:3000/ar", reuseExistingServer: true, timeout: 180_000 },
});
