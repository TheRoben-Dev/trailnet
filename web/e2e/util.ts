import { randomBytes } from "node:crypto";
import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import type { Value } from "../src/core/types";

export const id = (): string => randomBytes(16).toString("hex");
const HEAD = { "X-TrailNet": "1" };

/** Makes a profile on the server with some facts, as another device would. */
export async function profile(request: APIRequestContext, name: string, games: Record<string, Record<string, Value>> = {}): Promise<string> {
  const p = id();
  expect((await request.post("/api/profiles", { data: { id: p, name }, headers: HEAD })).ok()).toBe(true);
  await edit(request, p, games);
  return p;
}

export async function edit(request: APIRequestContext, p: string, games: Record<string, Record<string, Value>>, at = Date.now()): Promise<void> {
  const facts = Object.entries(games).flatMap(([game, f]) => Object.entries(f).map(([key, value]) => ({ game, key, value, editedAt: at, device: "0".repeat(32) })));
  expect((await request.post(`/api/profiles/${p}/exchange`, { data: { now: Date.now(), since: 0, facts }, headers: HEAD })).ok()).toBe(true);
}

/** Opens a page as a profile on a device that hasn't been used before. */
export async function openAs(context: BrowserContext, p: string, path = "/"): Promise<Page> {
  await context.addInitScript((current) => {
    if (localStorage.getItem("tn.current") === null) localStorage.setItem("tn.current", JSON.stringify(current));
    // The app drops a selected profile it doesn't know, so it starts with a placeholder name until the first sync.
    if (localStorage.getItem("tn.profiles") === null) localStorage.setItem("tn.profiles", JSON.stringify([{ id: current, name: "…" }]));
  }, p);
  const page = await context.newPage();
  await visit(page, path);
  return page;
}

/** Waits until the page's data has loaded, and every game's data is saved for offline use. */
export async function visit(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("header .sync")).toHaveText("Saved");
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect(page.getByText("Loading…")).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open("trailnet-data-v1")).match("/data/index.json")) !== undefined)).toBe(true);
}
