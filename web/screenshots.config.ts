import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defineConfig } from "@playwright/test";

// The README's pictures: `npm run screenshots`, after a sync. They show what was synced, on a copy, so your own
// profiles are never read or changed.
const synced = resolve(import.meta.dirname, "../.state/data"), port = 8432;
if (!existsSync(join(synced, "published/v1/index.json"))) throw new Error("Nothing is synced yet. Run `python -m trailnet.cli sync` in server/ first.");
// Playwright reads this file in every worker too, and only the first one needs the copy.
if (!process.env.TRAILNET_DEMO) {
  const copy = process.env.TRAILNET_DEMO = mkdtempSync(join(tmpdir(), "trailnet-demo-"));
  cpSync(synced, join(copy, "data"), { recursive: true });
  process.on("exit", () => { rmSync(copy, { recursive: true, force: true }); });
}

export default defineConfig({
  testDir: "screenshots",
  timeout: 45_000,
  workers: 2,
  fullyParallel: true,
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "off", locale: "en-GB", timezoneId: "Europe/Stockholm" },
  webServer: { command: `python3 ../testing/e2e_server.py ${port} "${process.env.TRAILNET_DEMO}"`, port, reuseExistingServer: false, timeout: 60_000 },
});
