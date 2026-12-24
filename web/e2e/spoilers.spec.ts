import { expect, test, type Page } from "@playwright/test";
import { finished, hsrSecrets, published, reading, seeFor, zzzSaid, zzzSecrets, type Published } from "../tests/data";
import type { Facts } from "../src/core/types";
import { edit, openAs, profile, visit } from "./util";

const lantern = published("testing/games/lanternfall"), hsr = published("games/hsr"), zzz = published("games/zzz"), rdr2 = published("games/rdr2"), warframe = published("games/warframe"), nms = published("games/nms"), gtavi = published("games/gtavi"), ark = published("games/ark"), gtav = published("games/gtav"), destiny2 = published("games/destiny2"), stardew = published("games/stardew"), skyrim = published("games/skyrim");
const markers = (text: string): string[] => [...new Set((text.match(/zq[a-z]+/gi) ?? []).map((m) => m.toUpperCase()))].sort();
// What the game itself keeps secret stays hidden however far the player is.
const EVERY = markers(JSON.stringify(lantern)).filter((m) => !["ZQSECRET", "ZQQUIET"].includes(m));
const LANTERN = ["/", ...["", "/keepers", "/achievements", "/guides", "/guides/guide-001", "/guides/guide-002", "/lore", "/lore/lore-001", "/lore/lore-002", "/lore/lore-003", ...lantern.lore.entries!.map((e) => `/lore/${e.id}`), "/progress"].map((p) => `/lanternfall${p}`)];

/** Guides and the stories written for TrailNet are read by readAll, which is quicker with this many. The game's own texts load later than their page, so they aren't. */
const slowly = (path: string): boolean => !path.startsWith("/guides/") && !path.startsWith("/lore/lore-");
const story = hsr.progress.points.filter((p) => p.kind === "main").map((p) => p.id);
const PROFILES: [string, Facts, Facts, string[]][] = [
  ["new", {}, {}, []],
  ["midway", finished(lantern.progress, "reef"), finished(hsr.progress, "m1021501"),
    ["ZQANY", "ZQBARE", "ZQCHAPTER", "ZQCRAFT", "ZQCROSSING", "ZQDEEP", "ZQDEEPBODY", "ZQDEEPSUMMARY", "ZQENTRYABOUT", "ZQENTRYBODY", "ZQENTRYLATER", "ZQENTRYPART", "ZQENTRYTITLE", "ZQFILMID", "ZQFINALE", "ZQFRIEND", "ZQHEADING", "ZQINLINE", "ZQKEEPER",
      "ZQLOREBODY", "ZQLOREINLINE", "ZQLORESUMMARY", "ZQLORETITLE", "ZQMISSION", "ZQSECTION", "ZQSHELF", "ZQSIDE", "ZQTIDE", "ZQABOUT"]],
  ["finished", finished(lantern.progress, "ending", "either"), finished(hsr.progress, ...story), EVERY],
];

/** Everything a person or a screen reader could get from the page: markup, accessibility tree, title and address. */
async function everything(page: Page): Promise<string> {
  const html = await page.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll("input, select, textarea")].map((e) => (e as HTMLInputElement).value).join(" "));
  // The hash in a built file's name can happen to look like a marker.
  return [html.replace(/(?<=")\/assets\/[^"]+/g, ""), await page.locator("body").ariaSnapshot(), await page.title(), page.url()].join("\n");
}

/** The markup and title of every guide and written story, opened one after another without loading the app again. There are hundreds. */
async function readAll(page: Page, game: string, { guides, lore }: Published): Promise<string> {
  await visit(page, `/${game}/guides`);
  const pages = await page.evaluate(async (paths) => {
    const read: string[] = [];
    for (const path of paths) {
      history.pushState(null, "", path);
      dispatchEvent(new PopStateEvent("popstate"));
      await new Promise((done) => setTimeout(done));
      await new Promise(requestAnimationFrame);
      read.push(`${document.title}\n${document.querySelector("article")?.outerHTML ?? ""}`);
    }
    return read;
  }, [...guides.guides.map((g) => `/${game}/guides/${g.id}`), ...lore.stories.map((s) => `/${game}/lore/${s.id}`)]);
  expect(pages.slice(0, guides.guides.length).filter((p) => !p.includes("guide-head"))).toEqual([]);
  expect(pages.slice(guides.guides.length).filter((p) => !p.includes('class="story"') || p.includes('aria-busy="true"'))).toEqual([]);
  // Those the player can read each show their own title, so a page that never changed would be noticed.
  expect(new Set(pages).size).toBeGreaterThan(game === "lanternfall" ? 0 : 20);
  return pages.join("\n");
}

/** `not` leaves out the results of games that have somebody of the same name, such as the Aria in Fortnite. */
async function search(page: Page, words: string[], not: string[] = []): Promise<string> {
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Search" });
  let found = "";
  for (const word of words) {
    await input.fill(word);
    found += await page.locator("#hits").evaluate((list, not) => [...list.children].filter((hit) => !not.some((game) => hit.getAttribute("data-to")?.startsWith(`/${game}/`))).map((hit) => hit.outerHTML).join(""), not);
  }
  await page.keyboard.press("Escape");
  return found;
}

for (const [name, lanternFacts, hsrFacts, allowed] of PROFILES) {
  test(`${name} profile: no trace of hidden content in the test game`, async ({ context, request }) => {
    const p = await profile(request, name, { lanternfall: { ...lanternFacts } });
    const page = await openAs(context, p);
    let seen = "";
    for (const path of LANTERN) {
      await visit(page, path);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
      for (const chip of await page.locator('main .chips button[aria-pressed="false"]').all()) { await chip.click(); seen += await everything(page); }
      seen += await everything(page);
    }
    seen += await search(page, [...EVERY, "ZQSECRET", "ZQQUIET"]);
    // Search snippets may cut a marker short.
    expect(markers(seen).filter((m) => !allowed.some((a) => a.startsWith(m)))).toEqual([]);
    // And what they have reached does show up, so the check above isn't passing on empty pages.
    for (const m of allowed.filter((m) => !["ZQANY"].includes(m) || name === "finished")) expect(markers(seen)).toContain(m);
  });

  test(`${name} profile: no hidden Star Rail names`, async ({ context, request }) => {
    test.setTimeout(90_000); // Every page to read is opened, which takes a slow machine a while.
    const p = await profile(request, name, { hsr: { ...hsrFacts, "plan/goal/b480-robin": 1, "plan/goal/b480-ellen": 2 } });
    const page = await openAs(context, p);
    const hidden = hsrSecrets(hsr, hsrFacts);
    let seen = "";
    const paths = ["", "/characters", "/characters/1308", "/characters/1001", "/characters/1005", "/gear/set-117", "/gear/set-314", "/gear/cone-23024",
      "/check", "/farm", "/teams", "/upgrades/1001", "/upgrades/1003", "/upgrades/1308", "/warps", "/pulls", "/news", ...["1498", "1495", "1433", "1441", "1405"].map((n) => `/news/${n}`), "/progress", "/achievements", ...reading(hsr).filter(slowly)];
    for (const path of paths) {
      await visit(page, `/hsr${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await readAll(page, "hsr", hsr);
    seen += await search(page, hidden.slice(0, 80));
    const text = seen.toLowerCase().replaceAll("&amp;", "&");
    expect(hidden.filter((n) => text.includes(n.toLowerCase()))).toEqual([]);
    expect(text.includes("acheron")).toBe(name === "finished");
    if (name !== "finished") expect(hidden.length).toBeGreaterThan(50);
  });
}

const chapters = zzz.progress.points.map((p) => p.id);
for (const [name, facts] of [["new", {}], ["midway", finished(zzz.progress, "q40601")], ["finished", finished(zzz.progress, ...chapters)]] as [string, Facts][]) {
  test(`${name} profile: no hidden Zenless Zone Zero names`, async ({ context, request }) => {
    test.setTimeout(90_000); // Every page to read is opened, which takes a slow machine a while.
    const goals = Object.fromEntries((zzz.banners as { id: string }[]).map((b, i) => [`plan/goal/${b.id}`, i + 1]));
    const page = await openAs(context, await profile(request, name, { zzz: { ...facts, ...goals } }));
    const hidden = zzzSecrets(zzz, facts);
    let seen = "";
    for (const path of ["", "/agents", "/agents/1191", "/agents/1371", "/agents/1601", "/gear/set-32500", "/gear/set-33100", "/gear/cone-14137", "/check", "/farm", "/teams", "/upgrades/1191", "/upgrades/1371", "/warps", "/pulls", "/news", "/news/266", "/news/1373", "/news/267",
      "/progress", "/achievements", ...reading(zzz).filter(slowly)]) {
      await visit(page, `/zzz${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await readAll(page, "zzz", zzz);
    seen += await search(page, hidden.slice(0, 80), ["fortnite", "gtavi", "ark", "skyrim"]);
    const said = zzzSaid(zzz, hsr, facts, seen.replaceAll("&amp;", "&"));
    expect(hidden.filter(said)).toEqual([]);
    expect(said("Yixuan")).toBe(name === "finished");
    if (name !== "finished") expect(hidden.length).toBeGreaterThan(30);
  });
}

const LATER = ["Arthur Morgan", "Davey Callander", "Eagle Flies", "Hosea Matthews", "Jenny Kirk", "Kieran Duffy", "Lenny Summers", "Susan Grimshaw", "Sean Macguire", "Graves", "New Austin", "Tumbleweed",
  "MacFarlane", "Pronghorn Ranch", "Cholla Springs", "The last goals"];
for (const [name, facts] of [["new", {}], ["midway", finished(rdr2.progress, "c4m14")], ["finished", finished(rdr2.progress, "e2m11")]] as [string, Facts][]) {
  test(`${name} profile: no hidden Red Dead Redemption 2 names`, async ({ context, request }) => {
    const page = await openAs(context, await profile(request, name, { rdr2: { ...facts, "map/graves/am": true, "map/on": "bones,graves,legends,legend-fish,sights,chests" } }));
    const p = seeFor(rdr2.progress, facts);
    // One mission is called the same as the game.
    const titles = rdr2.progress.points.filter((m) => m.title !== "Red Dead Redemption" && facts[`q/${m.id}`] !== true && !m.requires.every((r) => facts[`q/${r}`] === true)).map((m) => m.title);
    let seen = "";
    for (const path of ["", "/map", "/map/graves", "/map/graves/am", "/map/legends/buffalo", "/checklist", "/wildlife", "/wildlife/bear", "/wildlife/armadillo", "/sync", "/progress", "/achievements", "/guides", ...rdr2.guides.guides.map((g) => `/guides/${g.id}`)]) {
      await visit(page, `/rdr2${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await search(page, LATER);
    const text = seen.replaceAll("&amp;", "&"), hidden = [...LATER, ...titles];
    if (p("c6m21")) expect(LATER.filter((n) => !text.includes(n))).toEqual([]);
    else {
      expect(hidden.length).toBeGreaterThan(40);
      expect(hidden.filter((n) => text.includes(n))).toEqual([]);
    }
  });
}

const TENNO = ["Umbra", "Sirocco", "Mote Prism", "Kuva Fortress", "Höllvania", "Amar", "Archon", "Caliban Chassis", "Coda Hema"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(warframe.progress, "q18"), ["Umbra", "Sirocco", "Mote Prism", "Kuva Fortress", "Amar", "Archon", "Caliban Chassis"]],
  ["finished", finished(warframe.progress, ...warframe.progress.points.map((q) => q.id)), TENNO]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden Warframe names`, async ({ context, request }) => {
    test.setTimeout(90_000);
    const page = await openAs(context, await profile(request, name, { warframe: { ...facts } }));
    const items = (warframe as unknown as { mastery: { items: { id: string; name: string }[] } }).mastery.items.filter((i) => /Umbra|Sirocco|Mote|Kullervo|Coda|Caliban/.test(i.name)).map((i) => `/mastery/${i.id}`);
    const quests = warframe.progress.points.filter((q) => facts[`q/${q.id}`] !== true && !q.requires.every((r) => facts[`q/${r}`] === true)).map((q) => q.title)
      // These quests are also called what a place, a shop or a thing is.
      .filter((t) => !["Erra", "Tau", "Vox Solaris", "The Archwing", "Patient Zero"].includes(t));
    let seen = "";
    for (const path of ["", "/fissures", "/mastery", ...items, "/drops", "/drops/thing/forma-blueprint", "/drops/thing/caliban-chassis-blueprint", "/drops/place/amar", "/sync", "/progress", "/achievements", ...reading(warframe).filter(slowly)]) {
      await visit(page, `/warframe${path}`);
      seen += await everything(page);
      // One choice may take others away, so each is looked up again by its name.
      for (const name of await page.locator('main .chips button[aria-pressed="false"]').allTextContents()) {
        const chip = page.locator("main .chips button").filter({ hasText: name });
        if (await chip.count() === 1) { await chip.click({ timeout: 5000 }); seen += await everything(page); }
      }
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page);
    // A name in the address was typed by the test itself.
    seen = seen.replace(/https?:\/\/\S+/g, "") + await search(page, TENNO, ["ark", "stardew"]);
    const text = seen.replaceAll("&amp;", "&");
    expect([...TENNO.filter((n) => !open.includes(n)), ...quests].filter((n) => text.includes(n))).toEqual([]);
    expect(open.filter((n) => !text.includes(n))).toEqual([]);
  });
}

test("progress made elsewhere, the settings and reveal once change the page at once", async ({ context, request }) => {
  const p = await profile(request, "live");
  const page = await openAs(context, p, "/lanternfall/guides/guide-001");
  await expect(page.getByText("Instructions you may need are hidden")).toBeVisible();
  // Reveal once asks first, shows one part, and is forgotten after leaving.
  await page.getByRole("button", { name: /Reveal once/ }).nth(1).click();
  await expect(page.getByText("ZQINLINE")).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Reveal once" }).click();
  await expect(page.getByText("ZQINLINE")).toBeVisible();
  expect(markers(await everything(page))).toEqual(["ZQINLINE"]);
  await page.getByRole("link", { name: "Keepers" }).click();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Keeping your lamp lit");
  expect(markers(await everything(page))).toEqual([]);
  // Leaving hides it again even when the player is back before the other page was drawn.
  await page.getByRole("button", { name: /Reveal once/ }).nth(1).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reveal once" }).click();
  await expect(page.getByText("ZQINLINE")).toBeVisible();
  await page.evaluate(() => { [...document.querySelectorAll("a")].find((a) => a.textContent === "Keepers")!.click(); history.back(); });
  await expect(page).toHaveURL(/guide-001/);
  await expect(page.getByText("ZQINLINE")).toHaveCount(0);
  // Another device finishes the reef.
  await edit(request, p, { lanternfall: { ...finished(lantern.progress, "reef") } });
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.getByRole("heading", { name: /ZQHEADING/ })).toBeVisible();
  // The off switch.
  await page.goto("/settings");
  await page.getByLabel("Hide story spoilers").uncheck();
  await page.goto("/lanternfall/guides/guide-002");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ZQTITLE");
});

test("unmarking progress hides things again while offline", async ({ context, request }) => {
  const p = await profile(request, "offline", { lanternfall: { ...finished(lantern.progress, "ending") } });
  const page = await openAs(context, p, "/lanternfall/progress");
  await context.setOffline(true);
  await page.getByRole("checkbox", { name: /ZQFINALE/ }).click();
  await page.getByRole("link", { name: "Guides" }).click();
  await expect(page.getByText("A voyage guide for later")).toBeVisible();
  expect(markers(await everything(page))).toEqual([]);
});

const VOID = ["Mind Ark", "Soul Engine", "Captured Nanode", "Heart of the Sun", "Star Seed", "Atlantideum Chamber", "Telamon", "Artemis was here", "Recording 1", "Interface 1"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(nms.progress, "q04", "a01"), ["Mind Ark", "Captured Nanode", "Heart of the Sun", "Artemis was here", "Interface 1"]],
  ["finished", finished(nms.progress, ...nms.progress.points.map((q) => q.id)), VOID]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden No Man's Sky names`, async ({ context, request }) => {
    test.setTimeout(90_000);
    const page = await openAs(context, await profile(request, name, { nms: { ...facts } }));
    const items = (nms as unknown as { things: { items: { id: string; name: string; req?: string }[] } }).things.items.filter((i) => i.req || ["Gold", "Made-up Keepsake", "Glass", "Chromatic Metal"].includes(i.name)).map((i) => `/recipes/${i.id}`);
    const missions = nms.progress.points.filter((q) => facts[`q/${q.id}`] !== true && !q.requires.every((r) => facts[`q/${r}`] === true)).map((q) => q.title);
    let seen = "";
    for (const path of ["", "/plan", "/portals", "/bases", "/recipes", ...items, "/sync", "/progress", "/achievements", ...reading(nms).filter(slowly)]) {
      await visit(page, `/nms${path}`);
      seen += await everything(page);
      for (const chip of path === "/recipes" ? await page.locator("main .chips button").all() : []) { await chip.click(); seen += await everything(page); }
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page);
    // A name in the address was typed by the test itself.
    seen = seen.replace(/https?:\/\/\S+/g, "") + await search(page, VOID);
    const text = seen.replaceAll("&amp;", "&");
    expect([...VOID.filter((n) => !open.includes(n)), ...missions].filter((n) => text.includes(n))).toEqual([]);
    expect(open.filter((n) => !text.includes(n))).toEqual([]);
  });
}

const LEONIDA = ["Underwater discoveries", "Meditation spots", "Sunken treasure", "Wrecked Submarine", "Target decks", "Hi-Jacked", "The Truth Is Out There"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(gtavi.progress, "c2m05"), LEONIDA.slice(0, 4)], ["finished", finished(gtavi.progress, "c5m07"), LEONIDA.slice(0, 5)]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden Grand Theft Auto VI names`, async ({ context, request }) => {
    const page = await openAs(context, await profile(request, name, { gtavi: { ...facts, "map/on": "dives,meditation,treasures,bret,banks" } }));
    // One mission is named after a part of the city that's on the map from the start.
    const missions = gtavi.progress.points.filter((m) => m.title !== "Ocean Beach" && facts[`q/${m.id}`] !== true && !m.requires.every((r) => facts[`q/${r}`] === true)).map((m) => m.title);
    let seen = "";
    for (const path of ["", "/map", "/map/dives", "/map/bret", "/checklist", "/progress", "/achievements", ...reading(gtavi)]) {
      await visit(page, `/gtavi${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await search(page, LEONIDA);
    const text = seen.replaceAll("&amp;", "&");
    expect([...LEONIDA.filter((n) => !open.includes(n)), ...missions].filter((n) => text.includes(n))).toEqual([]);
    expect(open.filter((n) => !text.includes(n))).toEqual([]);
  });
}

const ANDREAS = ["Letter scraps", "Spaceship parts", "Nuclear waste", "Submarine pieces", "Epsilon tracts", "A Mystery, Solved", "From Beyond the Stars", "Waste Management"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(gtav.progress, "c3m07"), ["Letter scraps", "Spaceship parts", "Nuclear waste", "A Mystery, Solved", "From Beyond the Stars", "Waste Management"]],
  ["finished", finished(gtav.progress, "c6m02", "m08"), ANDREAS]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden Grand Theft Auto V names`, async ({ context, request }) => {
    // The texts here are invented and all alike, so every fifth is enough to see that a page keeps quiet.
    const some = gtav.lore.entries!.filter((_, n) => n % 5 === 0).map((e) => `/lore/${e.id}`);
    const page = await openAs(context, await profile(request, name, { gtav: { ...facts, "map/on": "scraps,spaceship,waste,submarine,tracts" } }));
    const missions = gtav.progress.points.filter((m) => facts[`q/${m.id}`] !== true && !m.requires.every((r) => facts[`q/${r}`] === true)).map((m) => m.title);
    let seen = "";
    for (const path of ["", "/map", "/map/scraps", "/map/waste", "/map/tracts", "/checklist", "/garage", "/sync", "/progress", "/achievements", "/guides", ...gtav.guides.guides.map((g) => `/guides/${g.id}`), "/lore", ...some]) {
      await visit(page, `/gtav${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // Some lists are drawn once they're opened.
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await search(page, ANDREAS);
    const text = seen.replaceAll("&amp;", "&");
    expect([...ANDREAS.filter((n) => !open.includes(n)), ...missions].filter((n) => text.includes(n))).toEqual([]);
    expect(open.filter((n) => !text.includes(n))).toEqual([]);
  });
}

const ARK = ["Overseer", "King Titan", "HLN-A", "The rulers of the Lost City"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(ark.progress, "b5"), ARK.slice(0, 1)], ["finished", finished(ark.progress, "b10"), ARK]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden ARK names`, async ({ context, request }) => {
    // The texts here are invented and all alike, so every fifth is enough to see that a page keeps quiet.
    const some = ark.lore.entries!.filter((_, n) => n % 5 === 0).map((e) => `/lore/${e.id}`);
    const page = await openAs(context, await profile(request, name, { ark: { ...facts } }));
    let seen = "";
    for (const path of ["", "/creatures", "/nursery", "/tames", "/guardians", "/sync", "/progress", "/achievements", "/lore", ...some]) {
      await visit(page, `/ark${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50);
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await search(page, ARK);
    expect(ARK.filter((n) => !open.includes(n) && seen.includes(n))).toEqual([]);
    expect(open.filter((n) => !seen.includes(n))).toEqual([]);
  });
}

const DESTINY = ["The Forsaken Prince", "Luna's Lost", "Regarding Stasis", "Lucent Tales", "Witness", "Cloud Strider Legacies", "The Rubicon", "The Garden-Way", "Meetings with friends and foes"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(destiny2.progress, "sk5", "bl10", "wq8"), DESTINY.slice(0, 5)], ["finished", finished(destiny2.progress, ...destiny2.progress.points.map((q) => q.id)), DESTINY]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden Destiny 2 names`, async ({ context, request }) => {
    test.setTimeout(90_000); // Every seal and Exotic is opened, which takes a slow machine a while.
    const some = destiny2.lore.entries!.filter((e, n) => n % 20 === 0 || DESTINY.includes(e.title)).map((e) => `/lore/${e.id}`), { seals } = destiny2.titles as { seals: { id: string }[] }, { items } = destiny2.exotics as { items: { id: string }[] };
    const page = await openAs(context, await profile(request, name, { destiny2: { ...facts } }));
    const missions = destiny2.progress.points.filter((q) => facts[`q/${q.id}`] !== true && !q.requires.every((r) => facts[`q/${r}`] === true)).map((q) => q.title)
      // These are also part of an expansion's name, a Triumph's and a perk's.
      .filter((t) => !["Beyond", "Charge", "Desperate Measures"].includes(t));
    let seen = "";
    for (const path of ["", "/titles", ...seals.map((s) => `/titles/${s.id}`), "/exotics", ...items.map((i) => `/exotics/${i.id}`), "/weapons", "/week", "/sync", "/progress", "/achievements", "/lore", ...some]) {
      await visit(page, `/destiny2${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50);
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await search(page, [...DESTINY, ...missions.slice(0, 20)], ["hsr", "zzz", "skyrim"]);
    const text = seen.replaceAll("&amp;", "&");
    expect([...DESTINY.filter((n) => !open.includes(n)), ...missions].filter((n) => text.includes(n))).toEqual([]);
    expect(open.filter((n) => !text.includes(n))).toEqual([]);
  });
}

const STARDEW = ["Sandy", "Kent", "Krobus", "Ginger Island", "Leo", "Mini-Forge", "Hopper"], EVERYTHING = finished(stardew.progress, ...stardew.progress.points.map((p) => p.id));
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(stardew.progress, "s03"), STARDEW.slice(0, 1)], ["finished", EVERYTHING, STARDEW]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden Stardew Valley names`, async ({ context, request }) => {
    test.setTimeout(90_000);
    const page = await openAs(context, await profile(request, name, { stardew: { ...facts } }));
    let seen = "";
    for (const path of ["", "/today", "/collection", "/bundles", "/villagers", "/crops", "/perfection", "/sync", "/progress", "/achievements", "/lore", ...stardew.lore.entries!.map((e) => `/lore/${e.id}`), ...["72d93daa", "c9e738a8", "53833b29"].map((p) => `/villagers/${p}`), "/collection/59c858fe", "/collection/6f4be848", "/collection/2ec04cc1", "/guides", ...stardew.guides.guides.map((g) => `/guides/${g.id}`)]) {
      await visit(page, `/stardew${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50);
      seen += await everything(page);
    }
    // Every group of the collection has its own list.
    await visit(page, "/stardew/collection");
    for (const group of await page.locator("main [role=group] button, main .segmented button").all()) { await group.click(); seen += await everything(page); }
    await visit(page, "/");
    seen += await everything(page) + await search(page, STARDEW, ["gtav", "skyrim"]);
    const has = (word: string): boolean => new RegExp(`\\b${word}\\b`).test(seen);
    expect(STARDEW.filter((n) => !open.includes(n) && has(n))).toEqual([]);
    expect(open.filter((n) => !has(n))).toEqual([]);
  });
}

const NORTH = ["Paarthurnax", "Nahkriin", "Kindred Judgment", "Kodlak's Journal", "Mirmulnir"];
for (const [name, facts, open] of [["new", {}, []], ["midway", finished(skyrim.progress, "mq4", "co5"), ["Kodlak's Journal", "Mirmulnir"]], ["finished", finished(skyrim.progress, "mq14", "mq14b", "dg12", "co5"), NORTH]] as [string, Facts, string[]][]) {
  test(`${name} profile: no hidden Skyrim names`, async ({ context, request }) => {
    // The texts here are invented and all alike, so every twelfth is enough, and the one that names a dragon.
    const some = skyrim.lore.entries!.filter((e, n) => n % 12 === 0 || e.title === "There Be Dragons").map((e) => `/lore/${e.id}`);
    const page = await openAs(context, await profile(request, name, { skyrim: { ...facts } }));
    let seen = "";
    for (const path of ["", "/map", "/collections", "/alchemy", "/sync", "/progress", "/achievements", "/lore", ...some]) {
      await visit(page, `/skyrim${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50);
      seen += await everything(page);
    }
    await visit(page, "/");
    seen += await everything(page) + await search(page, NORTH);
    const text = seen.replaceAll("&amp;", "&");
    expect(NORTH.filter((n) => !open.includes(n) && text.includes(n))).toEqual([]);
    expect(open.filter((n) => !text.includes(n))).toEqual([]);
  });
}
