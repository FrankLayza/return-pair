import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 75000,
  use: {
    baseURL: "http://127.0.0.1:5197",
    launchOptions: { channel: "msedge" },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", use: { viewport: { width: 375, height: 812 } } },
  ],
  webServer: {
    timeout: 900000,
    reuseExistingServer: !process.env.CI,
    command: process.env.RETURN_PAIR_VITE
      ? "pnpm run dev:vite --port 5197"
      : process.env.RETURN_PAIR_PREVIEW
        ? "pnpm run preview --port 5197"
        : "pnpm run build:next && pnpm exec next start --hostname 127.0.0.1 --port 5197",
    url: "http://127.0.0.1:5197",
    env: { RETURN_PAIR_TEST: "1" },
  },
});
