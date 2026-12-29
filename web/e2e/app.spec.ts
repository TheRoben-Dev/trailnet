import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { finished, published } from "../tests/data";
import { madeUpSave } from "../tests/nms-save";
import { madeUpSkyrimSave } from "../tests/skyrim-save";
import { madeUpFarm } from "../tests/stardew-save";
import { openAs, profile, visit } from "./util";

const hsr = published("games/hsr"), zzz = published("games/zzz"), rdr2 = published("games/rdr2"), nms = published("games/nms"), ark = published("games/ark"), gtav = published("games/gtav"), destiny2 = published("games/destiny2"), stardew = published("games/stardew"), skyrim = published("games/skyrim"), lantern = published("testing/games/lanternfall");
const MIDWAY = finished(hsr.progress, "m1030701");

test("two devices edit offline, and both end up with the same progress", async ({ browser, request }) => {
  const p = await profile(request, "Two devices", { lanternfall: { "q/arrive": true } });
  const [a, b] = [await browser.newContext(), await browser.newContext()];
  const [one, two] = [await openAs(a, p, "/lanternfall/progress"), await openAs(b, p, "/lanternfall/progress")];
  const lamps = "Lamps lit", missions = (page: typeof one) => page.getByRole("checkbox", { name: "Repair the ferry" });
  await expect(missions(two)).toBeVisible();
  await a.setOffline(true);
  await b.setOffline(true);
  await missions(one).click();
  await one.getByLabel(lamps).fill("5");
  await one.getByLabel(lamps).blur();
  await expect(one.locator("header .sync")).toHaveText("Saved on this device");
  await two.waitForTimeout(30);
  await two.getByLabel(lamps).fill("9"); // The later edit of the same fact.
  await two.getByLabel(lamps).blur();
  // The device with the later edit comes back first, so the older one must not overwrite it.
  await b.setOffline(false);
  await expect(two.locator("header .sync")).toHaveText("Saved");
  await a.setOffline(false);
  await expect(one.locator("header .sync")).toHaveText("Saved");
  await expect(one.getByLabel(lamps)).toHaveValue("9");
  await two.evaluate(() => dispatchEvent(new Event("online")));
  await expect(missions(two)).toBeChecked();
  await a.close();
  await b.close();
});

test("marking a mission offers everything before it, and unmarking offers what depends on it", async ({ context, request }) => {
  const p = await profile(request, "Graph", { lanternfall: { "q/arrive": true, "q/ferry": true, "q/reef": true } });
  const page = await openAs(context, p, "/lanternfall/progress");
  await page.getByText("The Dock").last().click();
  await page.getByRole("checkbox", { name: "Repair the ferry" }).click();
  await expect(page.getByRole("dialog")).toContainText("1 finished mission needs");
  await page.getByRole("button", { name: "Unmark all 2" }).click();
  await expect(page.getByText("ZQMISSION")).toHaveCount(0);
  await page.getByLabel(/full name of the mission/).fill("zqmission cross the reef");
  await page.getByRole("button", { name: "Set" }).click();
  await expect(page.getByRole("checkbox", { name: "Repair the ferry" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /ZQMISSION/ })).not.toBeChecked();
});

test("a UID import gives a build check and only suggests what it can prove", async ({ context, request }) => {
  const p = await profile(request, "Import", { hsr: { ...MIDWAY, "own/1003": true } });
  const page = await openAs(context, p, "/hsr/check");
  await page.getByLabel("Your UID").fill("12");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByRole("alert")).toContainText("9 or 10 digits");
  for (const [uid, text] of [["700000003", "No account has that UID"], ["700000004", "isn't answering"], ["700000002", "empty or hidden"]] as const) {
    await page.getByLabel("Your UID").fill(uid);
    await page.locator(".import form button").click();
    await expect(page.locator(".import")).toContainText(text);
  }
});

test("a build check explains itself and keeps working offline", async ({ context, request }) => {
  const p = await profile(request, "Check", { hsr: { ...MIDWAY, "own/1003": true } });
  const page = await openAs(context, p, "/hsr/check");
  await page.getByLabel("Your UID").fill("700000001");
  await page.locator(".import form button").click();
  await page.getByRole("button", { name: "Update profile" }).click();
  await expect(page.getByRole("heading", { name: "Acheron" })).toBeVisible();
  await page.getByRole("button", { name: /^Feet ?: 55 of 100$/ }).click();
  await expect(page.locator(".explain")).toContainText("1.70 useful rolls. A perfect relic for this character would have 7.00");
  await expect(page.locator(".fixes li").first()).toContainText("Izumo Gensei");
  await context.setOffline(true);
  await page.getByRole("link", { name: "Farm next" }).click();
  await expect(page.locator(".stop").first()).toBeVisible();
  await page.getByRole("link", { name: "Characters", exact: true }).click();
  // Himeko was marked by hand and isn't in the showcase. She's still owned.
  await page.getByLabel("Owned").selectOption("yes");
  await expect(page.locator(".roster")).toContainText("Himeko");
  await expect(page.locator(".roster li")).toHaveCount(6);
});

test("a speed target and a refresh show in the build check, and both survive a reload", async ({ context, request }) => {
  const { pack } = await import("../../games/hsr/web/showcase");
  const now = pack(hsr.showcase as Parameters<typeof pack>[0]);
  const before = JSON.parse(now["show/1308"] as string) as unknown[];
  (before[6] as [string, number][])[3]![1] = 0; // Her feet weren't leveled yet.
  before[7] = "2026-12-01T12:00:00+00:00";
  const p = await profile(request, "Growth", { hsr: { ...MIDWAY, uid: "700000001", "show/1308": JSON.stringify(before) } });
  const page = await openAs(context, p, "/hsr/check/1308");
  await expect(page.getByText("Nothing to compare yet")).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.locator(".changed li")).toHaveCount(1);
  await expect(page.locator(".changed")).toContainText("Acheron +5.0");
  await expect(page.locator(".past li")).toHaveCount(2);
  await expect(page.locator(".past li").first()).toContainText("Feet 15 → 55");
  await page.getByRole("combobox", { name: "Target" }).selectOption({ label: "200: 3 turns in the first cycle" });
  await expect(page.locator(".pace")).toContainText("short of 200");
  await expect(page.locator(".fixes")).toContainText("more speed to reach 200");
  await page.getByRole("combobox", { name: "Target" }).selectOption("own");
  await page.getByLabel("Your number").fill("90");
  await page.getByLabel("Your number").blur();
  await expect(page.locator(".pace")).toContainText("Reaches the target of 90");
  await expect(page.locator("header .sync")).toHaveText("Saved");
  await visit(page, "/hsr/check/1308");
  await expect(page.getByLabel("Your number")).toHaveValue("90");
  await expect(page.locator(".past li")).toHaveCount(2);
});

test("the calculator answers from the numbers entered, offline", async ({ context, request }) => {
  const p = await profile(request, "Warps", { hsr: { ...MIDWAY } });
  const page = await openAs(context, p, "/hsr/warps");
  await context.setOffline(true);
  await page.getByLabel("Pulls since your last 5★").fill("89");
  await page.getByLabel("Stellar Jade").fill("160");
  await expect(page.locator(".chance")).toContainText("50.0%");
  await page.getByText("My last 5★ here wasn't the featured one").click();
  await expect(page.locator(".chance")).toContainText("100%");
  await page.getByLabel("What are you pulling for?").selectOption("character-cone");
  await page.getByLabel("Special Passes").fill("60");
  await expect(page.getByRole("heading", { name: "Does the order matter?" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/[€$£]\s?\d|top.?up/i);
});

test("the planner spreads pulls over banners, offline, and keeps hidden names hidden", async ({ context, request }) => {
  const p = await profile(request, "Planner", { hsr: { ...MIDWAY, "warp/passes": 200, "plan/daily": 0 } });
  const page = await openAs(context, p);
  await page.clock.setFixedTime("2026-12-24T12:00:00Z");
  await visit(page, "/hsr/pulls");
  await context.setOffline(true);
  await expect(page.getByText("Your plan is empty")).toBeVisible();
  await page.getByRole("group", { name: "Characters", exact: true }).getByRole("button").first().click();
  const goals = page.locator(".goal");
  await expect(goals).toHaveCount(1);
  await expect(goals.first().locator(".goal-chance")).toContainText("100%");
  // Two banners that end together can change places, also when only one of them comes from a notice.
  await page.getByRole("button", { name: /\(soon\)$/ }).click();
  const last = goals.nth(1).getByRole("heading"), moved = await last.textContent();
  await goals.nth(1).getByRole("button", { name: /^Pull for / }).click();
  await expect(goals.first().getByRole("heading")).toHaveText(moved!);
  await goals.first().getByRole("button", { name: /^Remove / }).click();
  await expect(goals).toHaveCount(1);
  await page.getByText("Add one that isn't announced yet").click();
  await page.getByLabel("Name, if you like").fill("My favourite");
  await page.locator(".plan-choose").getByLabel("Pull by").fill("2027-03-01");
  await page.getByRole("button", { name: "Add to plan" }).click();
  await expect(goals).toHaveCount(2);
  await expect(goals.nth(1)).toContainText("My favourite");
  await expect(goals.nth(1).locator(".goal-chance")).not.toContainText("100%");
  await expect(page.locator(".outcome")).toContainText("chance of everything in your plan");
  await goals.nth(1).getByLabel("Extra jade").fill("32000");
  await expect(page.locator(".outcome .chance")).toContainText("100%");
  await expect(page.locator("main")).not.toContainText("Summeretto");
  await page.getByRole("button", { name: "Remove My favourite from the plan" }).click();
  await expect(goals).toHaveCount(1);
});

test("teams come from owned characters, follow choices and name nobody hidden", async ({ context, request }) => {
  const mine = Object.fromEntries(["1001", "1002", "1003", "1005", "1013", "1105"].map((id) => [`own/${id}`, true]));
  const p = await profile(request, "Teams", { hsr: mine });
  const page = await openAs(context, p, "/hsr/teams");
  await context.setOffline(true);
  await expect(page.locator(".squad").first().locator(".squad-members li")).toHaveCount(4);
  await expect(page.locator("main")).toContainText("someone beyond your trail");
  await expect(page.locator("main")).toContainText("activities are beyond your trail");
  await page.getByLabel("Activity").selectOption({ label: "Storage Zone" });
  await expect(page.locator(".team-title")).toContainText("Physical");
  await page.getByLabel("Build around").selectOption({ label: "Himeko" });
  await expect(page.locator(".squad").first()).toContainText("Himeko");
  await page.getByRole("button", { name: "Leave out Himeko" }).first().click();
  await expect(page.locator(".squad-members").first()).not.toContainText("Himeko");
  await page.getByRole("button", { name: "Bring back Himeko" }).click();
  await expect(page.getByRole("button", { name: "Bring back Himeko" })).toHaveCount(0);
});

test("moving a profile: export, then import as a new one", async ({ context, request }) => {
  const p = await profile(request, "Mover", { lanternfall: { "q/arrive": true, lamps: 7 } });
  const page = await openAs(context, p, "/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export/ }).click();
  await page.locator('input[type="file"]').setInputFiles(await (await download).path());
  await expect(page.getByRole("button", { name: "Mover", exact: true })).toHaveCount(2);
  await visit(page, "/lanternfall/progress");
  await expect(page.getByLabel("Lamps lit")).toHaveValue("7");
});

test("a new source is waiting, not failed, and shows up once it has synced", async ({ context, request }) => {
  let synced = false;
  await context.route("**/data/index.json", async (route) => {
    if (synced) return route.continue();
    const response = await route.fetch(), index = await response.json() as { games: { hsr: { sources: Record<string, unknown>[] } } };
    const news = index.games.hsr.sources.find((s) => s.name === "news")!;
    Object.assign(news, { ok: false, stale: true, error: null });
    delete news.syncedAt;
    delete news.checkedAt;
    await route.fulfill({ response, json: index });
  });
  const page = await openAs(context, await profile(request, "New source"), "/settings/updates");
  const source = page.locator("li", { hasText: "HoYoverse in-game notices" }).first(); // Star Rail comes first.
  await expect(source).toContainText("waiting for its first sync");
  await expect(source).not.toContainText("failed");
  await visit(page, "/hsr");
  await expect(page.locator("main")).toContainText("hasn't arrived yet: HoYoverse in-game notices");
  await expect(page.locator("main")).not.toContainText("last good copy");
  await visit(page, "/settings/updates");
  await expect(source).toContainText("waiting for its first sync");
  synced = true;
  await expect(source).toContainText("Synced", { timeout: 20_000 });
});

test("updates: a failed check says why and when the server tries again", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Limit"), "/");
  await page.route("**/api/updates", (route) => route.fulfill({ json: {
    installed: "0.9.0", latest: "0.9.0", auto: true, pending: [], lastCheck: new Date().toISOString(), history: [],
    lastError: "update check failed: GitHub has had too many requests from this network and asks to wait", retryAt: new Date(Date.now() + 1_800_000).toISOString(),
  } }));
  await visit(page, "/settings/updates");
  await expect(page.getByText("Couldn't check for updates: GitHub has had too many requests")).toContainText(/tries again by itself around .*\d:\d\d.* still running 0\.9\.0/);
});

test("updates: the buttons ask the host and nothing else", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Updates"), "/settings/updates");
  await page.getByRole("button", { name: "Check now" }).click();
  await expect.poll(async () => ((await (await request.get("/api/updates")).json()) as { pending: string[] }).pending).toContain("check");
});

const thing = (file: "exotics" | "weapons", name: string): string => (destiny2[file] as { items: { id: string; name: string }[] }).items.find((i) => i.name === name)!.id;
const PAGES = ["/", "/settings", "/settings/reminders", "/settings/accounts", "/settings/updates", "/settings/about", "/hsr", "/hsr/check/1308", "/hsr/farm", "/hsr/upgrades", "/hsr/upgrades/1308", "/hsr/teams", "/hsr/characters", "/hsr/characters/1308",
  "/hsr/gear/set-117", "/hsr/warps", "/hsr/pulls", "/hsr/news", "/hsr/news/1498", "/hsr/news/1433", "/hsr/progress", "/hsr/guides", "/hsr/guides/guide-001", "/hsr/guides/guide-004", "/lanternfall/guides/guide-001",
  "/lanternfall/lore/lore-001", "/zzz/lore/lore-001", "/zzz/lore/lore-006", "/hsr/lore/lore-001",
  ...([["hsr", hsr], ["zzz", zzz]] as const).flatMap(([id, g]) => ["/lore", ...g.lore.entries!.slice(0, 3).map((e) => `/lore/${e.id}`)].map((x) => `/${id}${x}`)),
  "/zzz", "/zzz/check", "/zzz/check/1191", "/zzz/check/1011", "/zzz/farm", "/zzz/upgrades/1191", "/zzz/teams", "/zzz/agents", "/zzz/agents/1191", "/zzz/gear/set-32500", "/zzz/gear/cone-14119", "/zzz/warps", "/zzz/pulls", "/zzz/news", "/zzz/news/266", "/zzz/news/1373",
  "/zzz/progress", "/zzz/guides", "/hsr/achievements", "/zzz/achievements", "/rdr2/achievements", "/rdr2", "/rdr2/map", "/rdr2/map/legends/bear", "/rdr2/checklist", "/rdr2/wildlife", "/rdr2/wildlife/bear", "/rdr2/sync", "/rdr2/progress", "/rdr2/guides", "/rdr2/guides/guide-001",
  "/fortnite", "/fortnite/map", "/fortnite/map/landmarks", "/fortnite/drop", "/fortnite/shop", "/fortnite/checklist", "/fortnite/stats", "/fortnite/achievements", "/fortnite/guides", "/fortnite/guides/guide-002",
  "/warframe", "/warframe/fissures", "/warframe/mastery", "/warframe/mastery/71421655", "/warframe/drops", "/warframe/drops/thing/forma-blueprint", "/warframe/drops/place/apollodorus-survival-mercury", "/warframe/sync",
  "/warframe/lore", "/warframe/lore/ee77343ce17", "/warframe/achievements", "/warframe/progress",
  "/nms", "/nms/plan", "/nms/portals", "/nms/bases", "/nms/recipes", "/nms/recipes/d52ff624", "/nms/sync", "/nms/lore", `/nms/lore/${nms.lore.entries![0]!.id}`, "/nms/achievements", "/nms/progress",
  "/gtavi", "/gtavi/map", "/gtavi/map/hoops", "/gtavi/checklist", "/gtavi/achievements", "/gtavi/progress", "/gtavi/guides", "/gtavi/guides/guide-001",
  "/gtav", "/gtav/map", "/gtav/map/jumps", "/gtav/checklist", "/gtav/garage", "/gtav/garage/adder", "/gtav/sync", "/gtav/lore", `/gtav/lore/${gtav.lore.entries![0]!.id}`, "/gtav/achievements", "/gtav/progress", "/gtav/guides", "/gtav/guides/guide-001",
  "/ark", "/ark/creatures", "/ark/creatures/rex", "/ark/creatures/umbra", "/ark/nursery", "/ark/tames", "/ark/guardians", "/ark/sync", "/ark/lore", `/ark/lore/${ark.lore.entries![0]!.id}`, "/ark/achievements", "/ark/progress",
  "/destiny2", "/destiny2/titles", "/destiny2/titles/379405979", "/destiny2/exotics", `/destiny2/exotics/${thing("exotics", "Outbreak Perfected")}`, "/destiny2/weapons", `/destiny2/weapons/${thing("weapons", "Fatebringer")}`, "/destiny2/week", "/destiny2/sync",
  "/destiny2/lore", `/destiny2/lore/${destiny2.lore.entries!.find((e) => !e.req)!.id}`, "/destiny2/achievements", "/destiny2/progress",
  "/stardew", "/stardew/today", "/stardew/collection", "/stardew/collection/9450eb31", "/stardew/collection/5b757f70", "/stardew/bundles", "/stardew/villagers", "/stardew/villagers/34f4371a", "/stardew/crops", "/stardew/perfection",
  "/stardew/sync", "/stardew/lore", `/stardew/lore/${stardew.lore.entries![0]!.id}`, "/stardew/achievements", "/stardew/progress", "/stardew/guides", "/stardew/guides/guide-001",
  "/skyrim", "/skyrim/map", "/skyrim/map/tombs", "/skyrim/collections", "/skyrim/alchemy", "/skyrim/alchemy/blue-mountain-flower", "/skyrim/sync", "/skyrim/lore", `/skyrim/lore/${skyrim.lore.entries![0]!.id}`, "/skyrim/achievements", "/skyrim/progress"];

test("RDR2: what's ticked on the map counts on the checklist, offline and with only a keyboard", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Rider"), "/rdr2/map/carvings");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Nearest one left" }).click();
  await expect(page.locator(".map-card")).toContainText("Rock carving");
  await page.locator(".map-card").getByRole("checkbox", { name: "Found" }).check();
  await page.getByText("Everything on the map, as a list").click();
  const list = page.locator(".map-list");
  await expect(list.getByRole("checkbox")).toHaveCount(10);
  await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await page.getByText("Hide what I've found").click();
  await list.getByRole("button", { name: /Rock carving 1,/ }).click();
  await expect(page.locator(".map-card")).toContainText("Rock carving 1");
  // The arrow keys and plus and minus move the map itself.
  const seen = () => page.locator(".map-frame svg").getAttribute("viewBox");
  const before = await seen();
  await page.locator(".map-frame").focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(seen).not.toBe(before);
  const wide = Number((await seen())!.split(" ")[2]);
  await page.keyboard.press("+");
  await expect.poll(async () => Number((await seen())!.split(" ")[2])).toBeLessThan(wide);
  await page.getByRole("link", { name: "Checklist" }).first().click();
  await page.getByText("Collectibles", { exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: /Rock carvings/ })).toHaveValue("1");
  await page.getByRole("button", { name: "One more: Rock carvings" }).click();
  await expect(page.getByRole("spinbutton", { name: /Rock carvings/ })).toHaveValue("2");
});

test("RDR2: tapping, dragging and zooming the map", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Tap"), "/rdr2/map/carvings/1");
  await expect(page.locator(".map-card")).toContainText("Rock carving 1");
  await page.locator(".map-frame").evaluate((e) => e.scrollIntoView({ block: "center" })); // All of it has to be in the window.
  const frame = (await page.locator(".map-frame").boundingBox())!, middle = [frame.x + frame.width / 2, frame.y + frame.height / 2] as const;
  await page.mouse.click(middle[0] + 90, middle[1] + 90);
  await expect(page.locator(".map-card")).toBeHidden();
  await page.mouse.click(...middle);
  await expect(page.locator(".map-card")).toContainText("Rock carving 1");
  await page.mouse.move(...middle);
  await page.mouse.down();
  await page.mouse.move(middle[0] + 100, middle[1], { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(middle[0], middle[1]);
  await expect(page.locator(".map-card")).toBeHidden();
  await page.mouse.click(middle[0] + 100, middle[1]);
  await expect(page.locator(".map-card")).toContainText("Rock carving 1");
  const top = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => scrollY)).toBe(top);
});

test("GTA VI: stunts ticked on the map count together on the checklist, offline too", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Driver"), "/gtavi/map/jumps");
  await context.setOffline(true);
  for (const layer of ["Stunt jumps", "BASE jumps"]) {
    if (layer !== "Stunt jumps") { await page.locator(".map-side").getByRole("checkbox", { name: "Stunt jumps" }).uncheck(); await page.locator(".map-side").getByRole("checkbox", { name: layer }).check(); }
    await page.getByRole("button", { name: "Nearest one left" }).click();
    await expect(page.locator(".map-card")).toContainText(layer);
    await page.locator(".map-card").getByRole("checkbox", { name: "Landed" }).check();
  }
  await page.locator(".tabs").getByRole("link", { name: "Checklist" }).click();
  await page.getByText("Races and games", { exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: /Stunts/ })).toHaveValue("2");
});

test("RDR2: Steam and a save both offer to set the progress, and nothing changes before that", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Sync"), "/rdr2/sync");
  const steam = page.getByLabel(/Your Steam profile/);
  const connect = async (who: string): Promise<void> => {
    await steam.fill(who);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
  };
  await connect("https://example.com/");
  await expect(page.locator(".steam")).toContainText("isn't a Steam profile");
  for (const [who, text] of [["nobody", "no profile with that name"], ["hermit", "Game details"]] as const) {
    await connect(who);
    await expect(page.locator(".steam .notice")).toContainText(text);
    await page.getByRole("button", { name: "Disconnect" }).click();
  }
  await connect("https://steamcommunity.com/id/made-up");
  await expect(page.locator("main")).toContainText("Banking, the Old American Art. That marks 59 missions");
  await page.getByRole("button", { name: "Add to the checklist" }).click();
  const title = "(Autosave) A Really Big Bastard (71.5%) - 07/17/21 22:47:38", bytes = Buffer.alloc(600);
  bytes.set([0, 0, 0, 4]);
  bytes.write(title, 4, "utf16le");
  await page.locator("input[type=file]").setInputFiles({ name: "SRDR30001", mimeType: "application/octet-stream", buffer: bytes });
  await expect(page.locator("main")).toContainText("71.5%");
  const missions = finished(rdr2.progress, "e2m09");
  await expect(page.locator("main")).toContainText(`That marks ${Object.keys(missions).length} missions`);
  await page.getByRole("button", { name: "Set my progress" }).last().click();
  await expect(page.locator("main")).toContainText("already includes");
  await page.getByRole("link", { name: "Map" }).first().click();
  await expect(page.locator(".map-side")).toContainText("Graves");
});

test("achievements: Steam fills them in on every device, and ticks made by hand stay", async ({ context, browser, request }) => {
  const p = await profile(request, "Collector"), page = await openAs(context, p, "/rdr2/achievements");
  const row = (name: string) => page.locator(".ach-list li", { hasText: name }).getByRole("checkbox");
  const open = async (): Promise<void> => page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
  await open();
  await row("Lending a Hand").check();
  await expect(page.locator(".ach-top")).toContainText("1 of 51 earned");
  await page.getByLabel(/Your Steam profile/).fill("made-up");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.locator(".steam")).toContainText("Steam answered");
  await expect(page.locator(".ach-top")).toContainText("11 of 51 earned");
  await open();
  await expect(row("Back in the Mud")).toBeDisabled();
  await expect(row("Lending a Hand")).toBeEnabled();
  // Another device needs nothing set up, and asking again keeps the tick.
  await expect(page.locator("header .sync")).toHaveText("Saved");
  const other = await openAs(await browser.newContext(), p, "/rdr2/achievements");
  await expect(other.locator(".ach-top")).toContainText("11 of 51 earned");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.locator(".steam")).toContainText("Steam answered");
  await expect(row("Lending a Hand")).toBeChecked();
  await visit(page, "/");
  await expect(page.locator("main")).toContainText("11 of 51");
  await visit(page, "/rdr2/achievements");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.locator(".ach-top")).toContainText("1 of 51 earned");
});

test("achievements: by hand, offline, with a whole group at once and an undo", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "By hand"), "/lanternfall/achievements");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Tick all 2 shown here" }).click();
  await page.getByRole("button", { name: "Tick them" }).click();
  await expect(page.locator(".ach-top")).toContainText("2 of 5 earned");
  await page.getByRole("button", { name: "Undo the last 2" }).click();
  await expect(page.locator(".ach-top")).toContainText("0 of 5 earned");
  // A hidden one can still be ticked by whoever knows its name.
  await page.getByRole("searchbox").fill("ZQCROSSING");
  await expect(page.locator(".empty")).toContainText("full name");
  await page.getByRole("searchbox").fill("zqcrossing dry feet");
  await page.getByRole("checkbox", { name: /Dry feet/ }).check();
  await page.getByRole("searchbox").fill("");
  await expect(page.locator(".ach-top")).toContainText("1 of 5 earned");
});

test("ZZZ: an import gives scores, places to farm and a squad, offline", async ({ context, request }) => {
  const p = await profile(request, "Proxy", { zzz: finished(zzz.progress, "q40601") });
  const page = await openAs(context, p, "/zzz/check");
  await page.getByLabel(/UID/).first().fill("1500000001");
  await page.getByRole("button", { name: /Import|Load/ }).first().click();
  await expect(page.locator("main")).toContainText("Loaded 3 agents");
  await context.setOffline(true);
  await page.locator('main a[href="/zzz/check/1191"]').first().click();
  await expect(page.getByRole("heading", { name: "Ellen" }).first()).toBeVisible();
  await expect(page.locator("main")).toContainText("88");
  await page.getByRole("link", { name: "Farm next" }).first().click();
  await expect(page.locator(".stop").first()).toContainText("60 Battery Charge a run");
  await page.getByRole("link", { name: "Teams" }).first().click();
  await expect(page.locator(".squad-members li")).toHaveCount(3);
  await page.getByLabel("Squads").selectOption("2");
  await expect(page.getByText("No full squad is left for this")).toBeVisible();
});

test("guides: search, topics and going back to the same list", async ({ context, request }) => {
  const p = await profile(request, "Reader", { zzz: finished(zzz.progress, "q100302000") });
  const page = await openAs(context, p, "/zzz/guides");
  const cards = page.locator("main .list a");
  await expect(page.getByRole("heading", { name: "Later on" })).toBeVisible();
  await page.getByRole("button", { name: /^Show all \d+: Characters/ }).click();
  await expect(page.getByRole("button", { name: /^Characters/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Find a guide").fill("ellen");
  await expect(cards).toHaveCount(1);
  await page.getByRole("button", { name: /^All/ }).click();
  await expect(cards.filter({ hasText: "An Ice squad around Ellen" })).toBeVisible();
  await cards.filter({ hasText: "An Ice squad around Ellen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("An Ice squad around Ellen");
  await page.goBack();
  await expect(page.getByLabel("Find a guide")).toHaveValue("ellen");
  // Somebody the player hasn't met can't be found, and the page doesn't say that they exist.
  await page.getByLabel("Find a guide").fill("yixuan");
  await expect(page.getByText("No guide you can read yet fits that")).toBeVisible();
});

// One part for each game, because there are too many pages for one test's time limit.
const gameOf = (path: string): string => path.split("/")[1]!;
const PARTS = [...new Set(PAGES.map(gameOf))].map((game) => [game, PAGES.filter((p) => gameOf(p) === game)] as const);
for (const [name, width] of [["phone", 380], ["desktop", 1280]] as const) for (const [part, pages] of PARTS) {
  test(`${name}: every page of ${part || "TrailNet"} is accessible and fits`, async ({ browser, request }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
    const showcase = hsr.showcase as Parameters<typeof import("../../games/hsr/web/showcase").pack>[0];
    const { pack } = await import("../../games/hsr/web/showcase");
    const squad = (await import("../../games/zzz/web/showcase")).pack(zzz.showcase as Parameters<typeof import("../../games/zzz/web/showcase").pack>[0]);
    const acheron = JSON.parse(pack(showcase)["show/1308"] as string) as unknown[];
    const older = { "spd/1308": 160, ...Object.fromEntries([60, 70].map((level) => [`past/0/1308/${level}`, JSON.stringify(acheron.with(0, level).with(7, `2026-11-${level - 50}T12:00:00Z`))])) };
    const p = await profile(request, "Axe", { hsr: { ...MIDWAY, "own/1308": true, "plan/goal/b480-robin": 1, "plan/goal/b480-ellen": 2, ...pack(showcase), ...older }, zzz: { ...finished(zzz.progress, "q40601"), ...squad }, lanternfall: finished(lantern.progress, "arrive") });
    const page = await openAs(context, p);
    for (const path of pages) {
      await visit(page, path);
      if (path === "/hsr/check/1308") await page.locator(".peaks button").nth(3).click();
      const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.failureSummary ?? ""}`).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} overflows`).toBeLessThanOrEqual(0);
    }
    await context.close();
  });
}

test("a number being typed survives a redraw of the page", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Typing", { hsr: { ...MIDWAY, "own/1003": true } }), "/hsr/upgrades");
  await page.getByText("What your runs drop").click();
  const drops = page.getByRole("group", { name: "Ascension materials" }), power = drops.getByLabel("Power spent"), found = drops.getByLabel("Ascension materials");
  await power.evaluate((a: HTMLInputElement) => { a.value = "60"; a.dispatchEvent(new Event("input", { bubbles: true })); });
  await found.evaluate((b: HTMLInputElement) => {
    const a = b.closest("[role=group], fieldset")!.querySelector("input")!;
    a.dispatchEvent(new Event("change", { bubbles: true }));
    b.focus(); b.value = "10"; b.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("header .sync")).toHaveText("Saved");
  await expect(power).toHaveValue("60");
  await expect(found).toHaveValue("10");
});

test("an upgrade plan counts what's missing, takes off what you have, and estimates power from your own runs, offline", async ({ context, request }) => {
  const p = await profile(request, "Upgrades", { hsr: { ...MIDWAY, "own/1003": true } });
  const page = await openAs(context, p, "/hsr/upgrades");
  await expect(page.locator(".up-who select")).toHaveValue("1003");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Everything maxed" }).click();
  await expect(page.locator(".up-total")).toContainText("No official number says how much a run drops");
  const shadow = page.locator(".up-stop", { hasText: "Ascension materials" });
  await expect(shadow).toContainText("65 needed");
  await shadow.getByLabel(/^You have/).fill("5");
  await shadow.getByLabel(/^You have/).blur();
  await expect(shadow).toContainText("65 needed, 60 missing");
  await page.getByText("What your runs drop").click();
  const drops = page.getByRole("group", { name: "Ascension materials" });
  await drops.getByLabel("Power spent").fill("60");
  await drops.getByLabel("Ascension materials").fill("10");
  await drops.getByLabel("Ascension materials").blur();
  await expect(shadow).toContainText("≈12 runs, 360 Trailblaze Power");
  await expect(page.locator(".chance")).toContainText("≈360");
  // A trace that needs a later ascension takes the level along.
  await page.getByRole("button", { name: "Only the next ascension" }).click();
  await expect(page.getByLabel("Level, goal", { exact: true })).toHaveValue("20");
  await page.getByLabel("Skill, goal", { exact: true }).selectOption("10");
  await expect(page.locator(".up-plan")).toContainText("the goal counts level 70");
  await page.reload();
  await expect(page.getByLabel("Skill, goal", { exact: true })).toHaveValue("10");
});

test("news: the calendar, one hidden part revealed, and offline", async ({ context, request }) => {
  const p = await profile(request, "News", { hsr: { ...MIDWAY, level: 15 } });
  const page = await openAs(context, p);
  await page.clock.setFixedTime("2026-12-24T12:00:00Z");
  await visit(page, "/hsr/news");
  const events = page.locator(".events > li");
  await expect(events.first()).toContainText("19days left");
  await expect(events.filter({ hasText: "Containment Starts With a Roll" })).toContainText("Trailblaze Level 21, you're at 15");
  await expect(page.locator("main")).not.toContainText("Film Reel");
  await context.setOffline(true);
  await page.getByRole("link", { name: /^A new mission/ }).click();
  await expect(page.getByText("Trailblaze Level ≥ 21")).toBeVisible();
  await expect(page.getByText("Finality")).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal once" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Reveal once" }).click();
  await expect(page.getByText("The phantom of Finality")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Film Reel");
  await expect(page.locator("main")).not.toContainText("Now, Lay Laughter");
});

test("lore: an official video asks nothing of YouTube before play, and then says only which site it's on", async ({ context, request, baseURL }) => {
  const asked: { url: string; referer: string | undefined }[] = [];
  let reply = (): void => {};
  const answer = new Promise<void>((done) => { reply = done; });
  await context.route(/youtube|ytimg|google/, async (route) => {
    asked.push({ url: route.request().url(), referer: (await route.request().allHeaders()).referer });
    await answer;
    await route.fulfill({ contentType: "text/html", body: "<p>The film plays</p>" });
  });
  const page = await openAs(context, await profile(request, "Viewer"), "/lanternfall/lore");
  await expect(page.getByRole("link", { name: /The first lamp/ })).toContainText("Video 2:05");
  await page.getByRole("link", { name: /The first lamp/ }).click();
  await expect(page.getByRole("link", { name: "Watch on YouTube" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=lampfilm-01");
  const play = page.getByRole("button", { name: "Play the video, 2:05" });
  await context.setOffline(true);
  await expect(play).toBeDisabled();
  await expect(page.locator(".film")).toContainText("Needs an internet connection");
  await context.setOffline(false);
  await expect(play).toBeEnabled();
  expect(asked).toEqual([]);
  await play.click();
  // Until YouTube answers, its frame is see-through and the sign behind it can be seen. A white box would say nothing.
  await expect(page.getByRole("status").filter({ hasText: "Loading the video…" })).toBeVisible();
  expect(await page.locator(".film iframe").evaluate((frame) => getComputedStyle(frame).colorScheme)).toBe("light");
  reply();
  await expect(page.frameLocator(".film iframe").getByText("The film plays")).toBeVisible();
  await expect(page.locator(".film-loading")).toHaveCount(0);
  expect(asked).toEqual([{ url: expect.stringMatching(/^https:\/\/www\.youtube-nocookie\.com\/embed\/lampfilm-01\?/) as unknown as string, referer: `${new URL(baseURL!).origin}/` }]);
  // A story still ahead has no player either.
  await visit(page, "/lanternfall/lore/lore-003");
  await expect(page.locator(".film")).toHaveCount(0);
});

test("lore: a book from the game reads offline, is kept as finished, and leads to the next one", async ({ context, request }) => {
  const p = await profile(request, "Reader", { hsr: { ...MIDWAY } });
  const page = await openAs(context, p, "/hsr/lore");
  await expect(page.getByRole("heading", { name: "Jarilo-VI" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Amphoreus");
  const index = (await (await request.get("/data/index.json")).json()) as { games: Record<string, { texts?: string | null }> };
  const withTexts = Object.values(index.games).filter((g) => g.texts).length;
  expect(withTexts).toBeGreaterThan(5);
  await expect.poll(() => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat().filter((u) => u.endsWith("/texts.json")).length)).toBe(withTexts);
  await context.setOffline(true);
  await page.getByRole("searchbox", { name: "Find" }).fill("umbrella");
  await page.getByRole("link", { name: /Lost umbrella report/ }).first().click();
  const title = page.getByRole("heading", { level: 1 });
  await expect(page.locator(".story-text")).toContainText("My umbrella is gone.");
  await expect(page.locator(".guide-foot")).toContainText("The game's own text, © COGNOSPHERE.");
  await expect(page.locator("main")).not.toContainText("Written by AI");
  await page.getByRole("button", { name: "Mark as finished" }).click();
  await expect(page.getByRole("button", { name: "Finished" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("navigation", { name: "More stories" }).getByRole("link").first().click();
  await expect(title).toHaveText("Lost umbrella report (continued)");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole("link", { name: "Lore", exact: true }).first().click();
  await expect(page.locator(".lore-count")).toContainText("1 of ");
  await expect(page.getByRole("link", { name: "Continue reading" })).toBeVisible();
  // The rest is only a number, which doesn't say which worlds are still ahead.
  await expect(page.locator(".lore-later")).toContainText("beyond your trail");
});

test("keyboard: skip link, search and results", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Keys", { hsr: { ...MIDWAY } }), "/hsr");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200))).toContain("Skip to content");
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Search" }).fill("acheron");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/characters\/1308/);
});


test("phone: nothing in the header overlaps, also without a connection", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 402, height: 760 }, reducedMotion: "reduce" });
  const page = await openAs(context, await profile(request, "Alexandrina the Great", { lanternfall: { "q/arrive": true } }), "/lanternfall/progress");
  const overlaps = () => page.locator("header.top").evaluate((top) => {
    const boxes = [...top.children].filter((e) => getComputedStyle(e).position !== "absolute").map((e) => e.getBoundingClientRect());
    const brand = top.querySelector(".brand")!; // Squeezed, its text runs out of its box and under the next one.
    return brand.scrollWidth > brand.clientWidth || boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
  });
  expect(await overlaps()).toBe(false);
  await context.setOffline(true);
  await page.getByRole("checkbox", { name: "Repair the ferry" }).click();
  await expect(page.locator("header .sync")).toHaveText("Saved on this device");
  for (const width of [320, 360, 402]) {
    await page.setViewportSize({ width, height: 760 });
    expect(await overlaps(), `${width}`).toBe(false);
  }
  await context.close();
});

test("start page: every game's card has the same shape, and the feed follows the games you pick", async ({ browser, request }) => {
  const p = await profile(request, "Shelf"), context = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });
  const page = await openAs(context, p), cards = page.locator(".games > li[data-game]");
  const shapes = await cards.evaluateAll((all) => all.map((e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return [s.borderRadius, s.boxShadow, Math.round(b.width), Math.round(b.height), e.querySelectorAll(".now > li").length, e.querySelectorAll("nav a").length > 1].join(); }));
  expect(shapes.length).toBeGreaterThan(4);
  expect(new Set(shapes).size).toBe(1);
  const feed = page.getByRole("region", { name: "What's new" });
  await expect(feed).toContainText("The Hammer Is Down");
  const left = async (l: typeof feed): Promise<number> => (await l.boundingBox())!.x, top = async (l: typeof feed): Promise<number> => (await l.boundingBox())!.y;
  expect(await left(feed)).toBeGreaterThan(await left(cards.nth(1)));
  expect(Math.abs(await top(feed) - await top(cards.first()))).toBeLessThan(2);
  await feed.getByRole("button", { name: "Change the games in What's new" }).click();
  await page.getByRole("checkbox", { name: "Fortnite in What's new" }).uncheck();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(feed).not.toContainText("The Hammer Is Down");
  await expect(page.locator("header .sync")).toHaveText("Saved");
  // Another device, a phone, has the same choice, and the feed below the games.
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" }), other = await openAs(phone, p);
  await expect(other.getByRole("region", { name: "What's new" })).not.toContainText("The Hammer Is Down");
  expect(await top(other.getByRole("region", { name: "What's new" }))).toBeGreaterThan(await top(other.locator(".games > li[data-game]").last()));
  await phone.close();
  await context.close();
});

test("start page: pinned games come first as cards, and the others are a short list", async ({ browser, request }) => {
  const p = await profile(request, "Pins"), context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await openAs(context, p), pin = (name: string, on = page) => on.getByRole("button", { name: `Pin ${name} to the top` });
  const cards = page.locator(".games > li[data-game] h2"), rows = page.locator(".games-rest strong"), usual = await cards.allTextContents();
  await expect(rows).toHaveCount(0);
  await pin("Zenless Zone Zero").focus();
  await page.keyboard.press("Enter");
  await expect(cards).toHaveText(["Zenless Zone Zero"]);
  await expect(pin("Zenless Zone Zero")).toBeFocused();
  await pin("Warframe").click();
  await expect(cards).toHaveText(["Zenless Zone Zero", "Warframe"]);
  await expect(rows).toHaveText(usual.filter((n) => n !== "Zenless Zone Zero" && n !== "Warframe"));
  await expect(page.locator(".earned li a").first()).toHaveText("Zenless Zone Zero");
  expect(new Set(await page.locator(".games-rest > li").evaluateAll((all) => all.map((e) => { const b = e.getBoundingClientRect(); return [getComputedStyle(e).borderRadius, Math.round(b.width), Math.round(b.height)].join(); }))).size).toBe(1);
  await expect(page.locator("header .sync")).toHaveText("Saved");
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" }), other = await openAs(phone, p), list = other.locator(".games-rest");
  await expect(other.locator(".games > li[data-game] h2")).toHaveText(["Zenless Zone Zero", "Warframe"]);
  const { violations } = await new AxeBuilder({ page: other as never }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  // The list stays where it is on the screen, so several can be pinned in a row.
  const last = list.locator(".pin").last(), name = (await list.locator("strong").last().textContent())!;
  await last.scrollIntoViewIfNeeded();
  const y = (await list.boundingBox())!.y;
  await last.click();
  await expect(other.locator(".games > li[data-game] h2")).toHaveText(["Zenless Zone Zero", "Warframe", name]);
  expect(Math.abs((await list.boundingBox())!.y - y)).toBeLessThan(2);
  await expect(pin(name, other)).toBeFocused();
  await expect(other.locator("header .sync")).toHaveText("Saved");
  await phone.close();
  await context.close();
});

test("start page: a daily is ticked off on every device until it starts over", async ({ browser, request }) => {
  const p = await profile(request, "Dailies", { core: { "pin/warframe": 1 } }), open = async (later = 0) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" });
    if (later) await context.clock.setFixedTime(Date.now() + later);
    return openAs(context, p);
  };
  const page = await open(), today = page.getByRole("region", { name: "Today" }), sortie = "Sortie, Warframe";
  // Only the pinned game has routines here.
  await expect(today.getByRole("checkbox", { name: "Daily Training" })).toHaveCount(0);
  await today.getByRole("checkbox", { name: sortie }).check();
  await expect(today).toContainText("1 of ");
  await expect(page.locator("header .sync")).toHaveText("Saved");
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  const other = await open();
  await expect(other.getByRole("checkbox", { name: sortie })).toBeChecked();
  await expect(other.locator(".to-do li").last()).toContainText("Sortie");
  const tomorrow = await open(25 * 3_600_000);
  await expect(tomorrow.getByRole("checkbox", { name: sortie })).not.toBeChecked();
  for (const x of [page, other, tomorrow]) await x.context().close();
});

test("start page: a hidden game leaves the page, and waits under More games", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" }), page = await openAs(context, await profile(request, "Hides"));
  const main = page.locator("main"), more = page.locator(".games-more");
  await expect(main).toContainText("The Hammer Is Down");
  await page.getByRole("button", { name: "Choose games", exact: true }).click();
  await page.getByRole("checkbox", { name: "Fortnite on the start page" }).uncheck();
  await expect(page.getByRole("checkbox", { name: "Fortnite in What's new" })).toBeDisabled();
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(main).not.toContainText("The Hammer Is Down");
  await expect(main.getByRole("link", { name: "Fortnite" })).toHaveCount(0);
  await more.getByText("More games").click();
  await more.getByRole("link", { name: "Fortnite" }).click();
  await expect(page).toHaveURL(/\/fortnite$/);
  await page.goBack();
  await page.getByRole("button", { name: "Choose games", exact: true }).click();
  await page.getByRole("checkbox", { name: "Fortnite on the start page" }).check();
  await expect(main).toContainText("The Hammer Is Down");
  await expect(more).toHaveCount(0);
  await context.close();
});

test("phone: the bar fits every place, and More opens the rest", async ({ browser, request }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 760 }, reducedMotion: "reduce" });
  const page = await openAs(context, await profile(request, "Thumb", { hsr: { ...MIDWAY } }), "/hsr");
  const bar = page.getByRole("navigation", { name: "Honkai: Star Rail" }), more = bar.getByRole("button", { name: "More" });
  await expect(bar.getByRole("link")).toHaveText(["Home", "Build check", "Farm next", "Characters"]);
  expect(await bar.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(0);
  await more.click();
  const sheet = page.getByRole("dialog", { name: "More in Honkai: Star Rail" });
  await expect(sheet.getByRole("link")).toHaveText(["Upgrades", "Teams", "Pull calculator", "Pull planner", "News", "Guides", "Lore", "Achievements", "Progress"]);
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(more).toBeFocused();
  await more.click();
  await sheet.getByRole("link", { name: "Teams" }).click();
  await expect(page).toHaveURL(/\/hsr\/teams$/);
  await expect(sheet).toBeHidden();
  await expect(more).toHaveAttribute("aria-current", "true");
  // The page that is open already is a way out too.
  await more.click();
  await sheet.getByRole("link", { name: "Teams" }).click();
  await expect(sheet).toBeHidden();
  // Between a phone and a wide window, the same places are at the top. Nothing scrolls sideways at any width.
  for (const width of [390, 768, 800, 1023, 1024, 1100, 1215, 1216, 1280, 1440]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(more).toBeVisible({ visible: width < 1216 });
    expect(await bar.evaluate((n) => n.scrollWidth - n.clientWidth), `${width}`).toBeLessThanOrEqual(0);
  }
  // Every theme has its own letters and keys, so each needs its own look.
  for (const game of ["zzz", "rdr2", "fortnite", "warframe", "nms", "gtavi", "ark", "gtav", "destiny2", "stardew", "skyrim"]) {
    await visit(page, `/${game}`);
    for (const width of [390, 768, 1024, 1216, 1280, 1312, 1320, 1440]) {
      await page.setViewportSize({ width, height: 760 });
      expect(await page.locator(".tabs").evaluate((n) => n.scrollWidth - n.clientWidth), `${game} ${width}`).toBeLessThanOrEqual(0);
    }
  }
  await page.setViewportSize({ width: 360, height: 760 });
  await visit(page, "/settings");
  expect(await page.locator(".tabs").evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(0);
  // A game with one page more than fits keeps four and puts the rest under More.
  await visit(page, "/lanternfall");
  await expect(page.locator(".tabs a:visible")).toHaveText(["Home", "Keepers", "Guides", "Lore"]);
  await page.locator(".tabs .more").click();
  await expect(page.getByRole("dialog").getByRole("link")).toHaveText(["Achievements", "Progress"]);
  await context.close();
});

test("Fortnite: a landing is picked and logged, and a visited place counts on the checklist", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Jumper"), "/fortnite/drop");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Pick a place" }).click();
  const place = (await page.locator(".fn-pick strong").textContent())!;
  await expect(page.locator(".map-pin.chosen")).toHaveCount(1);
  await page.getByLabel(/Your placement/).fill("7");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".fn-table tbody tr")).toHaveText([`${place}17.00`]);
  await page.getByText("Places you never want").click();
  await page.locator(".fn-avoid").getByRole("checkbox", { name: "Burdies" }).check();
  await expect(page.locator(".fn-pick")).toContainText(place === "Burdies" ? "14 places" : "13 places");
  await context.setOffline(false);
  await visit(page, "/fortnite/map/named");
  await page.getByRole("button", { name: "Nearest one left" }).click();
  await page.locator(".map-card").getByRole("checkbox", { name: "Visited" }).check();
  await visit(page, "/fortnite/checklist");
  await page.getByText("See the island", { exact: true }).click();
  await expect(page.getByRole("spinbutton", { name: /Named locations you've visited/ })).toHaveValue("1");
});

test("Fortnite: the shop can be searched, and a wish stays", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Shopper"), "/fortnite/shop");
  await page.getByLabel("Search", { exact: true }).fill("kane");
  await expect(page.locator(".fn-shop li").first()).toContainText("Nightmare Yule Bundle");
  await page.getByRole("button", { name: "Add to wishlist Nightmare Yule Bundle" }).click();
  await expect(page.locator(".fn-wishes")).toContainText("In the shop now for 2,100 V-Bucks");
  await visit(page, "/fortnite");
  await expect(page.locator(".today")).toContainText("Nightmare Yule Bundle is here");
});

test("Fortnite: stats ask for the server's key once, and stay when a lookup fails", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Stats"), "/fortnite/stats"), name = page.getByLabel("Your display name");
  await name.fill("Made Up");
  await page.getByRole("button", { name: "Show my stats" }).click();
  await page.getByLabel("Key", { exact: true }).fill("made-up-key");
  await page.getByRole("button", { name: "Save the key" }).click();
  await expect(page.locator(".fn-stats")).toContainText("10.0%");
  await page.getByRole("button", { name: "All time" }).click();
  await expect(page.locator(".fn-stats")).toContainText("1,000");
  await name.fill("hermit");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.locator("main")).toContainText("turn on Public Game Stats");
  await expect(page.locator(".fn-stats")).toContainText("1,000");
});

test("Warframe: the open fissures, by difficulty and relic", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Tenno"), "/warframe/fissures"), rows = page.locator(".wf-fissures li");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("closes soon");
  await page.getByRole("button", { name: "Neo", exact: true }).click();
  await expect(rows).toHaveText([/Neo.*Survival.*left/]);
  await page.getByRole("button", { name: "Steel Path" }).click();
  await expect(rows).toHaveText([/Lith.*Defense/]);
  await expect(page.locator(".wf-trader")).toContainText("Prisma Skana");
  // What was fetched stays on the page when the connection goes.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Ask again" }).click();
  await expect(page.locator("main .notice")).toContainText("You're offline");
  await expect(rows).toHaveCount(1);
});

test("Warframe: things are ticked, found and counted, offline too", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Collector"), "/warframe/mastery"), standing = page.locator(".wf-standing");
  await context.setOffline(true);
  await expect(standing).toContainText("2,500 more mastery to Mastery Rank 1");
  await page.getByRole("checkbox", { name: "Ash is mastered" }).check();
  await expect(standing).toContainText("4,000 more mastery to Mastery Rank 2");
  await page.getByLabel("Search", { exact: true }).fill("prisma");
  await expect(page.locator(".wf-items li")).toHaveCount(1);
  await page.getByLabel("Search", { exact: true }).fill("");
  await page.getByRole("button", { name: /^Star chart/ }).click();
  await page.getByText("Earth", { exact: true }).click();
  await page.getByRole("checkbox", { name: "E Prime is done", exact: true }).check();
  await expect(standing).toContainText("3,976 more mastery");
  await page.getByRole("link", { name: "Drops" }).first().click();
  // The page before has a Search too, and it's there until this one is drawn.
  await expect(page.getByRole("heading", { level: 1, name: "Drops" })).toBeVisible();
  await page.getByLabel("Search", { exact: true }).fill("rhino prime chassis");
  await page.getByRole("link", { name: "Rhino Prime Chassis Blueprint" }).click();
  await expect(page.locator("main")).toContainText("Part of Rhino Prime");
  await page.getByRole("button", { name: "Radiant" }).click();
  await page.goBack();
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue("rhino prime chassis");
});

test("Warframe: ranks come in from the game, and the story only moves when asked", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Import"), "/warframe/sync"), field = page.getByLabel(/That page, or only the id/), go = page.getByRole("button", { name: "Bring in my ranks" });
  await expect(go).toBeDisabled();
  await field.fill("0".repeat(24));
  await go.click();
  await expect(page.locator("main .notice")).toContainText("knows no player with that id");
  await field.fill(`{"user_id":"${"1".repeat(24)}","email":"somebody@example.com"}`);
  await go.click();
  await expect(page.locator("main")).toContainText("Connected to MadeUp");
  await expect(page.locator("main")).toContainText("You've finished Heart of Deimos");
  await visit(page, "/warframe/mastery");
  await expect(page.locator(".wf-standing")).toContainText("In the game you're Mastery Rank 4");
  await expect(page.getByRole("checkbox", { name: "Excalibur is mastered" })).toBeChecked();
  await expect(page.locator(".wf-items")).toContainText("Rank 20 of 30");
  await visit(page, "/warframe/sync");
  await page.getByRole("button", { name: "Set my progress" }).click();
  await expect(page.getByText("You've finished Heart of Deimos")).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect" }).first().click();
  await visit(page, "/warframe/mastery");
  await expect(page.getByRole("checkbox", { name: "Excalibur is mastered" })).not.toBeChecked();
});

test("No Man's Sky: a plan goes down to what to gather, offline too", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Traveller"), "/nms/plan"), search = page.getByLabel("What do you want to make?");
  await context.setOffline(true);
  await search.fill("stasis");
  await page.getByRole("button", { name: /^Stasis Device/ }).click();
  await expect(search).toHaveValue("");
  const steps = page.locator(".nms-steps li"), needs = page.locator(".nms-needs > li");
  await expect(steps.last()).toContainText("1 Stasis Device");
  const gold = needs.filter({ has: page.getByRole("link", { name: "Condensed Carbon", exact: true }) });
  await expect(gold).toContainText("to find");
  const amount = Number((await gold.locator("small").textContent())!.replace(/\D/g, ""));
  await page.getByLabel("How many Stasis Device to make").fill("2");
  await page.getByLabel("How many Stasis Device to make").blur();
  await expect(gold).toContainText(`${(amount * 2).toLocaleString("en")} to find`);
  await page.getByLabel("How many Condensed Carbon you have").fill("999999");
  await page.getByLabel("How many Condensed Carbon you have").blur();
  await expect(gold).toHaveClass(/done/);
  // Another way to get a part takes its own parts along.
  const before = await steps.count();
  await page.getByLabel("How to get Quantum Processor").selectOption({ label: "Find or buy it" });
  await expect.poll(() => steps.count()).toBeLessThan(before);
  await expect(needs.filter({ hasText: "Quantum Processor" })).toContainText("2 to find");
  await page.getByRole("button", { name: "Take Stasis Device off the plan" }).click();
  await expect(page.locator("main")).toContainText("Nothing on your plan yet");
});

test("No Man's Sky: coordinates become glyphs, and a place is saved, changed and deleted", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Dialler"), "/nms/portals"), field = page.getByLabel("Coordinates or address"), result = page.locator(".nms-result");
  await field.fill("0804:0083:0804:0001");
  await expect(result).toContainText("000104005005");
  await page.getByRole("button", { name: "Clear" }).click();
  for (const glyph of [2, 1, 1, 2, 1, 5, 1, 1, 6, 1, 1]) await page.getByRole("group", { name: "Glyphs", exact: true }).getByRole("button", { name: `Glyph ${glyph}`, exact: true }).click();
  await expect(result).toHaveCount(0);
  await page.getByRole("group", { name: "Glyphs", exact: true }).getByRole("button", { name: "Glyph 6", exact: true }).click();
  await expect(result).toContainText("0804:0083:0804:0001");
  await result.getByLabel("Name").fill("Red ship");
  await result.getByRole("button", { name: "Save this place" }).click();
  const place = page.locator(".nms-spots li", { hasText: "Red ship" });
  await expect(place).toContainText("100104005005");
  await place.getByRole("button", { name: "Edit Red ship" }).click();
  await place.getByLabel("Note").fill("Lands in the second wave");
  await place.getByRole("button", { name: "Save this place" }).click();
  await expect(place).toContainText("second wave");
  await place.getByRole("button", { name: "Delete Red ship" }).click();
  await place.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.locator("main")).toContainText("Nothing saved yet");
});

test("No Man's Sky: a save brings in things, bases and glyphs, and never leaves the browser", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Saver"), "/nms/sync"), file = page.locator("input[type=file]"), sent: string[] = [];
  page.on("request", (r) => { sent.push(r.postData() ?? ""); });
  await file.setInputFiles({ name: "save.hg", mimeType: "application/octet-stream", buffer: Buffer.from("not a save") });
  await expect(page.locator("main .notice")).toContainText("Nothing was changed");
  const address = ((3n << 52n) | (0x0a4n << 40n) | (0xfdn << 24n) | (0x1c3n << 12n) | 0xe57n).toString();
  const save = madeUpSave(nms.save as Record<string, string>, { stock: { ASTEROID2: 1234, SECRETTHING: 1 }, glyphs: 0b111, bases: [{ name: "Made-up Ridge", address, parts: 12 }] });
  // The game's small file about the save is newer, and doesn't count.
  await file.setInputFiles([{ name: "save.hg", mimeType: "application/octet-stream", buffer: Buffer.from(save) }, { name: "mf_save.hg", mimeType: "application/octet-stream", buffer: Buffer.from("x") }]);
  await expect(page.locator("main")).toContainText("Loaded Made-up trip");
  await expect(page.locator(".nms-sync")).toContainText("3B");
  await expect(page.locator("header .sync")).toHaveText("Saved");
  expect(sent.filter((s) => s.includes("SECRETTHING") || s.includes("PersistentPlayerBases"))).toEqual([]);
  await visit(page, "/nms/bases");
  await expect(page.locator(".nms-spots li")).toContainText("30A4FD1C3E57");
  await page.getByRole("button", { name: "Edit Made-up Ridge" }).click();
  await page.getByLabel("Note").fill("Needs a roof");
  await page.getByRole("button", { name: "Save the note" }).click();
  await visit(page, "/nms/portals");
  await expect(page.getByRole("group", { name: "Glyphs you've found" }).getByRole("button", { pressed: true })).toHaveCount(3);
  await visit(page, "/nms/sync");
  await page.getByRole("button", { name: "Forget it" }).click();
  await visit(page, "/nms/bases");
  await expect(page.locator("main")).toContainText("No bases yet");
});

/** A creature as ARK writes it to a file, with invented numbers. */
const exported = (more: Record<string, string>): string => {
  const facts = { DinoID1: "11", DinoID2: "22", DinoClass: '"/Game/PrimalEarth/Dinos/Rex/Rex_Character_BP.Rex_Character_BP_C"', bIsFemale: "True", TamedName: "Made-up Marrow", CharacterLevel: "212", BabyAge: "1", ...more };
  return `[Dino Data]\n${Object.entries(facts).map(([k, v]) => `${k}=${v}`).join("\n")}\n\n[Max Character Status Values]\n${[8800, 1260, 9000, 390, 15000, 100, 0, 640, 2.55, 0, 0, 0].map((v, n) => `Value${n}=${v}`).join("\n")}\n`;
};

test("ARK: files from the game become tames and a nursery, and never leave the browser", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Tamer"), "/ark/sync");
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") sent.push(r.postData() ?? ""); });
  const file = page.locator('input[type="file"]'), ini = (name: string, text: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  await file.setInputFiles(ini("notes.ini", "[Shopping]\nmilk=2"));
  await expect(page.getByRole("alert")).toContainText("isn't a creature");
  await file.setInputFiles([ini("a.ini", exported({ TamerString: "Private Tribe" })), ini("b.ini", exported({ DinoID1: "33", TamedName: "Made-up Tinder", BabyAge: "0.3" })), ini("c.ini", exported({ DinoID1: "44", DinoClass: '"/Game/Mods/X.Modded_C"' }))]);
  await expect(page.getByText("2 creatures are in")).toBeVisible();
  await expect(page.getByText(/doesn't know, most likely from a mod/)).toBeVisible();
  await visit(page, "/ark/tames");
  await expect(page.locator(".ark-kind h3")).toHaveText(["Made-up Marrow", "Made-up Tinder"]);
  await expect(page.locator(".ark-kind li").first()).toContainText("355%");
  await visit(page, "/ark/nursery");
  await expect(page.locator(".ark-young > li")).toHaveCount(1);
  await expect(page.locator(".ark-young > li")).toContainText("30%");
  expect(sent.join()).not.toContain("Private Tribe");
});

test("ARK: taming and an egg follow the server's rates, offline too", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Breeder"), "/ark/creatures/rex");
  await context.setOffline(true);
  await expect(page.locator(".ark-best")).toContainText("17 Exceptional Kibble");
  await page.locator(".ark-rates summary").click();
  await page.getByLabel("Rates").selectOption({ label: "My own" });
  await page.getByLabel("Taming", { exact: true }).fill("4");
  await page.getByLabel("Taming", { exact: true }).blur();
  await expect(page.locator(".ark-best")).toContainText("5 Exceptional Kibble");
  await page.getByRole("button", { name: "Start an egg now" }).click();
  await page.getByRole("link", { name: "your nursery" }).click();
  const young = page.locator(".ark-young > li");
  await expect(young).toContainText("Waiting to be born");
  await young.getByRole("button", { name: "Born now" }).click();
  await expect(young).toContainText("Baby");
  await young.getByLabel("Grown, in %").fill("60");
  await young.getByLabel("Grown, in %").blur();
  await expect(young).toContainText("Adolescent");
  await young.getByRole("button", { name: "Remove" }).click();
  await young.getByRole("button", { name: "Yes, remove it" }).click();
  await expect(young).toHaveCount(0);
});

test("ARK: a tame is written down by hand with only a keyboard", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Console"), "/ark/tames");
  await page.getByLabel("Write one down").fill("otter");
  await page.keyboard.press("Enter");
  await page.getByLabel("Name", { exact: true }).fill("Pebble");
  await page.getByLabel("Level").fill("150");
  await page.getByLabel("Weight").fill("210");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ark-kind li")).toContainText("Pebble");
  await expect(page.locator(".ark-kind li dl > div")).toHaveCount(1);
});

test("Destiny 2: progress comes in from Bungie once the server has a key, and the story only moves when asked", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Guardian"), "/destiny2/sync"), field = page.getByLabel("Your Bungie Name"), go = page.getByRole("button", { name: "Bring in my progress" });
  await field.fill("Guardian");
  await go.click();
  await expect(page.locator("main .notice")).toContainText("That isn't a Bungie Name");
  await field.fill("Made-up Guardian#0042");
  await go.click();
  // Both browsers use one server, so the key may be there already.
  const connected = page.getByText("Connected to Made-up Guardian#0042"), key = page.getByLabel("API key");
  await expect(connected.or(key)).toBeVisible();
  if (await key.isVisible()) {
    await key.fill("another-made-up-key");
    await page.getByRole("button", { name: "Save the key" }).click();
    await expect(page.locator("main")).toContainText("Bungie didn't accept the server's key");
    await key.fill("made-up-key");
    await page.getByRole("button", { name: "Save the key" }).click();
  }
  await expect(connected).toBeVisible();
  await expect(page.locator("main")).toContainText("2 Exotics");
  await expect(page.locator("main")).toContainText("Your Triumphs say you've been through The Witch Queen. That marks 8 missions.");
  await visit(page, "/destiny2/titles/379405979");
  await expect(page.locator("main")).toContainText("2 Triumphs left before you can call yourself Harbinger");
  await expect(page.locator("main")).toContainText("50% done");
  await visit(page, "/destiny2/exotics");
  await expect(page.getByRole("checkbox", { name: "You have Ace of Spades" })).not.toBeChecked();
  await page.getByLabel("Find by name").fill("sunshot");
  await expect(page.getByRole("checkbox", { name: "You have Sunshot" })).toBeChecked();
  await visit(page, "/destiny2/week");
  await expect(page.locator("main")).toContainText("Bungie lists these raids this week.");
  await visit(page, "/destiny2/sync");
  await page.getByRole("button", { name: "Set my progress" }).click();
  await expect(page.getByText("Your Triumphs say")).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await visit(page, "/destiny2/titles/379405979");
  await expect(page.locator("main")).toContainText("10 Triumphs between you and the title Harbinger");
});

test("Destiny 2: Triumphs are ticked, weapons are found by perk and raids are ticked for the week, offline too", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Hunter"), "/destiny2/titles/379405979");
  await context.setOffline(true);
  await page.getByRole("checkbox", { name: /^Lunar Rover/ }).check();
  await expect(page.locator("main")).toContainText("9 Triumphs left");
  await page.getByRole("link", { name: "Weapons" }).first().click();
  await page.getByLabel("Perk", { exact: true }).fill("firefly");
  await expect(page.getByRole("button", { name: "Remove Firefly" })).toBeVisible();
  await page.getByLabel("Perk", { exact: true }).fill("Explosive Payload");
  await expect(page.locator(".d2-guns strong")).toHaveText(["Fatebringer"]);
  await page.getByRole("link", { name: /^Fatebringer/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Fatebringer" })).toBeVisible();
  // The perks asked for are still there after looking at a weapon.
  await page.goBack();
  await expect(page.locator(".d2-guns li")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove Firefly" }).click();
  await page.getByRole("button", { name: "Remove Explosive Payload" }).click();
  await expect(page.locator(".d2-guns li")).toHaveCount(6);
  await page.getByRole("link", { name: "This week" }).first().click();
  await page.getByRole("checkbox", { name: /^Vault of Glass/ }).check();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /^Vault of Glass/ })).toBeChecked();
});

test("Stardew Valley: a save fills the pages in, and never leaves the browser", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Farmer"), "/stardew/sync");
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") sent.push(r.postData() ?? ""); });
  const file = page.locator('input[type="file"]'), xml = (name: string, text: string) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(text) });
  await file.setInputFiles(xml("Holiday", "<Notes>milk</Notes>"));
  await expect(page.getByRole("alert")).toContainText("Nothing was changed");
  const save = madeUpFarm({ name: "Willow", season: "fall", day: 16, year: 2, farmers: [{ name: "Made-up Moss", shipped: { "24": 9 }, fish: ["143"], friends: { Haley: 1010 }, mail: ["canReadJunimoText"] }, { name: "Private Fern" }], bundles: { 0: [true, true] } });
  await file.setInputFiles([xml("Willow_1", save), xml("SaveGameInfo", "<Farmer />")]);
  await page.getByRole("button", { name: "Made-up Moss" }).click();
  await expect(page.getByText("Done. See")).toBeVisible();
  await page.getByRole("button", { name: /^Mark/ }).click();
  await visit(page, "/stardew/today");
  await expect(page.locator("main .lead")).toContainText("fall 16, year 2");
  await visit(page, "/stardew/collection/b9a0fa6a");
  await expect(page.getByRole("checkbox", { name: "Shipped" })).toBeChecked();
  await visit(page, "/stardew/villagers/34f4371a");
  await expect(page.getByRole("img", { name: "4 of 8 hearts" })).toBeVisible();
  expect(sent.join()).not.toContain("Private Fern");
  await visit(page, "/stardew/sync");
  await page.getByRole("button", { name: "Clear this farm" }).click();
  await page.getByRole("button", { name: "Clear it" }).click();
  await visit(page, "/stardew/collection/b9a0fa6a");
  await expect(page.getByRole("checkbox", { name: "Shipped" })).not.toBeChecked();
});

test("Stardew Valley: the date and ticks work by hand, offline too", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Console farmer"), "/stardew/today");
  await context.setOffline(true);
  await page.getByRole("combobox", { name: "Season" }).selectOption("winter");
  await page.getByLabel("Day", { exact: true }).fill("28");
  await page.getByLabel("Day", { exact: true }).blur();
  await expect(page.locator("main .lead")).toContainText("winter 28, year 1");
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.locator("main .lead")).toContainText("spring 1, year 2");
  await page.getByRole("link", { name: "Collection" }).first().click();
  await page.getByRole("searchbox").fill("parsnip");
  await page.getByRole("link", { name: "Parsnip", exact: true }).click();
  const shipped = page.getByRole("checkbox", { name: "Shipped" });
  // Following a link moves the focus to the new page first.
  await expect(page.locator("main")).toBeFocused();
  await shipped.focus();
  await page.keyboard.press("Space");
  await expect(shipped).toBeChecked();
});

test("Skyrim: a bag of ingredients becomes potions, offline and with only a keyboard", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Brewer"), "/skyrim/alchemy");
  await context.setOffline(true);
  await expect(page.getByText("A potion takes at least two ingredients")).toBeVisible();
  for (const name of ["Blue Mountain Flower", "Wheat"]) {
    await page.getByRole("searchbox", { name: "Search by name or effect" }).fill(name);
    await page.getByRole("checkbox", { name: `I have ${name}`, exact: true }).focus();
    await page.keyboard.press("Space");
  }
  await expect(page.locator(".sky-potions li")).toHaveCount(1);
  await expect(page.locator(".sky-potions")).toContainText("Restore Health");
  await page.reload();
  await expect(page.locator(".sky-potions li")).toHaveCount(1);
  await page.getByRole("button", { name: "Empty the bag" }).click();
  await expect(page.locator(".sky-potions")).toHaveCount(0);
});

test("Skyrim: a save shows how far each achievement is, and never leaves the browser", async ({ context, request }) => {
  const page = await openAs(context, await profile(request, "Saver"), "/skyrim/sync");
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") sent.push(r.postData() ?? ""); });
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: "notes.ess", mimeType: "application/octet-stream", buffer: Buffer.from("milk") });
  await expect(page.getByRole("alert")).toContainText("can't read that as a Skyrim save");
  await file.setInputFiles({ name: "Save3.ess", mimeType: "application/octet-stream", buffer: Buffer.from(madeUpSkyrimSave({ stats: { "Locations Discovered": 74, "Private Number": 1 } })) });
  await expect(page.getByText("Made-up Maren")).toBeVisible();
  await expect(page.locator(".sky-counts")).toContainText("74 of 100");
  await page.reload();
  await expect(page.locator(".sky-counts")).toContainText("27 of 50");
  await page.getByRole("button", { name: "Forget it" }).click();
  await expect(page.locator(".sky-counts")).toHaveCount(0);
  expect(sent.join()).not.toMatch(/Private Number|TESV/);
});

test("a game's moving background rests when it's out of sight, and stands still on request", async ({ browser, request }) => {
  const p = await profile(request, "Stargazer", { hsr: { ...MIDWAY } });
  const running = (page: Page): Promise<number> => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest(".scene")).length);
  const context = await browser.newContext({ viewport: { width: 402, height: 760 } }), page = await openAs(context, p, "/hsr/characters");
  await expect(page.locator(".sky b").first()).toBeAttached();
  await expect.poll(() => running(page)).toBeGreaterThan(20);
  await page.evaluate(() => { document.body.style.minHeight = "400vh"; scrollTo(0, 2400); });
  await expect.poll(() => running(page)).toBe(0);
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(() => running(page)).toBeGreaterThan(20);
  await context.close();

  const still = await browser.newContext({ viewport: { width: 402, height: 760 }, reducedMotion: "reduce" }), other = await openAs(still, p, "/hsr/characters");
  await expect(other.locator(".sky b").first()).toBeAttached();
  expect(await running(other)).toBe(0);
  await other.goto("/");
  await expect(other.locator(".sky")).toHaveCount(0);
  await still.close();
});
