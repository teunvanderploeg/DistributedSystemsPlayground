import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1366, height: 768 },
    trace: "retain-on-failure",
  },
  expect: { timeout: 10000 },
  webServer: [
    {
      command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
      url: "http://127.0.0.1:4173",
    },
    {
      command: "cargo build --locked --release --bin replica && node scripts/cluster.mjs",
      url: "http://127.0.0.1:4174",
      timeout: 180000,
    },
  ],
})
