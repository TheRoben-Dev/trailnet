import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const OLD = "Where to, ", NEW = "Onward now, ";
let port = 8432, ORIGIN = "", server: ChildProcess, dist: string;

/** Turns the built app into the next version: one changed file with a new name, and a new service worker. */
function release(): void {
  const assets = join(dist, "assets");
  const old = readdirSync(assets).find((f) => /^index-.*\.js$/.test(f))!, next = "index-NEXTVERS.js";
  const code = readFileSync(join(assets, old), "utf8");
  expect(code).toContain(OLD);
  writeFileSync(join(assets, old), code.replaceAll(OLD, NEW));
  renameSync(join(assets, old), join(assets, next));
  for (const file of ["index.html", "sw.js"]) {
    const text = readFileSync(join(dist, file), "utf8").replaceAll(old, next);
    writeFileSync(join(dist, file), file === "sw.js" ? text.replace(/[0-9a-f]{12}/, "fedcba987654") : text);
  }
}

test.beforeEach(async () => {
  ORIGIN = `http://127.0.0.1:${++port}`;
  dist = join(mkdtempSync(join(tmpdir(), "trailnet-pwa-")), "dist");
  cpSync(resolve(import.meta.dirname, "../dist-e2e"), dist, { recursive: true });
  server = spawn("python3", [resolve(import.meta.dirname, "../../testing/e2e_server.py"), String(port)], { env: { ...process.env, TRAILNET_STATIC: dist }, stdio: "inherit" });
  await expect.poll(async () => fetch(`${ORIGIN}/health`).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
});
test.afterEach(() => { server.kill("SIGKILL"); });

const controlled = (page: Page): Promise<unknown> => page.waitForFunction(() => navigator.serviceWorker.controller !== null);
const checkForUpdate = (page: Page): Promise<void> => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update(); });

test.describe.configure({ mode: "serial" });

test("an installed app moves to a new version by itself, but never while something is being typed", async ({ page }) => {
  await page.goto(ORIGIN);
  await page.getByLabel("Profile name").fill("Offline");
  await page.getByRole("button", { name: "Create profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where to, Offline?");
  await controlled(page);
  // Without a reload first, as on the very first visit.
  await page.getByRole("link", { name: "Offline" }).click();
  await page.getByLabel("Add a profile").fill("Half a na");
  release();
  await checkForUpdate(page);
  await expect(page.getByText("A new version of TrailNet is ready")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByLabel("Add a profile")).toHaveValue("Half a na");
  await page.getByLabel("Add a profile").fill("");
  await page.getByLabel("Add a profile").blur();
  // The next move inside the app is a safe moment. No cache was cleared by hand, and the profile is still there.
  await page.locator("header .brand").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Onward now, Offline?");
  await expect(page.getByText("A new version of TrailNet is ready")).toHaveCount(0);
});

test("the app starts and keeps edits without a server", async ({ page }) => {
  await page.goto(ORIGIN);
  await page.getByLabel("Profile name").fill("Train ride");
  await page.getByRole("button", { name: "Create profile" }).click();
  await controlled(page);
  await page.goto(`${ORIGIN}/lanternfall/guides/guide-001`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Keeping your lamp lit");
  await page.waitForFunction(async () => (await (await caches.open("trailnet-data-v1")).match("/data/index.json")) !== undefined);
  server.kill("SIGKILL");
  await expect.poll(async () => fetch(`${ORIGIN}/health`).then(() => true, () => false)).toBe(false);
  await page.goto(`${ORIGIN}/lanternfall/progress`); // A cold start, straight into a page that wasn't opened before.
  await page.getByRole("checkbox", { name: "Light the first lamp" }).click();
  await expect(page.getByRole("checkbox", { name: "Light the first lamp" })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Light the first lamp" })).toBeChecked();
  await expect(page.locator("header .sync")).toHaveText("Saved on this device");
  await page.goto(`${ORIGIN}/hsr/warps`);
  await expect(page.locator(".chance")).toBeVisible();
});

test("fonts for rarer letters are fetched when a page needs one, and then work offline", async ({ page, context }) => {
  await page.goto(ORIGIN);
  await controlled(page);
  const fonts = (): Promise<string[]> => page.evaluate(async () => {
    const name = (await caches.keys()).find((n) => n.startsWith("trailnet-app-"))!;
    return (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname).filter((f) => f.endsWith(".woff2"));
  });
  const before = await fonts();
  expect(before.length).toBeGreaterThan(0);
  expect(before.filter((f) => !/-latin-(?!ext-)/.test(f))).toEqual([]);
  await page.evaluate(async () => { await document.fonts.load("1rem 'Figtree Variable'", "ő"); });
  await expect.poll(async () => (await fonts()).filter((f) => f.includes("figtree-latin-ext")).length).toBe(1);
  await context.setOffline(true);
  await page.reload();
  expect(await page.evaluate(async () => (await document.fonts.load("1rem 'Figtree Variable'", "ő")).length)).toBe(1);
});
