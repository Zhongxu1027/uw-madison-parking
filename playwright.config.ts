import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5183/uw-madison-parking/";

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  reporter: "list",
  timeout: 30_000,
  use: {
    browserName: process.env.PW_BROWSER === "webkit" ? "webkit" : "chromium",
    // Isolate mocked feed changes from browser-level requests made after worker activation.
    // The offline suite explicitly enables the production service worker.
    serviceWorkers: "block",
    baseURL, viewport: { width: 1366, height: 800 }, timezoneId: "America/Los_Angeles",
    launchOptions: process.env.PW_BROWSER === "webkit" ? {} : { executablePath: process.env.CHROME_BIN },
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run build && npm exec -- vite preview --host 127.0.0.1 --port 5183 --strictPort --base=/uw-madison-parking/",
    env: { VITE_PARKING_API_URL: "", VITE_GOATCOUNTER_ENDPOINT: "" },
    url: baseURL,
    timeout: 60_000,
  },
});
