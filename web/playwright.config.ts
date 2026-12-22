import { defineConfig } from "@playwright/test";

const port = 8431;
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "off" },
  webServer: { command: `python3 ../testing/e2e_server.py ${port}`, port, reuseExistingServer: false, timeout: 60_000 },
});
