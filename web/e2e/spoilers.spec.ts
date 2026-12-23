import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { finished, published, seeFor } from "../tests/data";
import type { Facts, Req } from "../src/core/types";
import { edit, openAs, profile, visit } from "./util";

const lantern = published("testing/games/lanternfall"), hsr = published("games/hsr"), zzz = published("games/zzz"), rdr2 = published("games/rdr2");
const markers = (text: string): string[] => [...new Set((text.match(/zq[a-z]+/gi) ?? []).map((m) => m.toUpperCase()))].sort();
const EVERY = [...new Set([...markers(JSON.stringify(lantern))])].sort();
const LANTERN = ["", "/keepers", "/guides", "/guides/guide-001", "/guides/guide-002", "/progress"].map((p) => `/lanternfall${p}`);

interface Roster { characters: Record<string, { name: string; req?: Req; twin?: string }>; cones: Record<string, { name: string; req?: Req }>; sets: Record<string, { name: string; req?: Req; places: { name: string; req?: Req }[] }> }
const roster = hsr.roster as Roster;
const materials = (hsr.upgrades as { items: Roster["sets"] }).items;
/** Guest characters the content calls free of story. The saved roster is older than some, and then their banner falls back to a mission. */
const spoilers = readFileSync("../games/hsr/content/spoilers.yaml", "utf8");
const guests = new Set(hsr.guides.guides.filter((g) => g.refs.some((r) => spoilers.includes(`"${r.replace("char:", "")}": open`))).map((g) => g.title.split(":")[0]!));
/** Every name a profile must not see. Mission titles count once the mission can't be started yet. */
function secrets(facts: Facts): string[] {
  const see = seeFor(hsr.progress, facts), done = new Set(Object.keys(facts).map((k) => k.slice(2)));
  const closed = hsr.progress.points.filter((p) => !done.has(p.id) && (p.any ? !p.requires.some((r) => done.has(r)) : !p.requires.every((r) => done.has(r))));
  const gear = [...Object.values(materials), ...Object.values(roster.sets)];
  // Some missions are named after a kind of place. That word is fine once the player may see such a place.
  const open = new Set([...hsr.progress.points.filter((p) => !closed.includes(p)).map((p) => p.title), ...gear.flatMap((s) => s.places.filter((p) => !p.req || see(p.req)).map((p) => p.name))]);
  return [
    ...Object.values(roster.characters).filter((c) => c.req && !see(c.req, "roster")).map((c) => c.name),
    ...Object.values(roster.cones).filter((c) => c.req && !see(c.req, "roster")).map((c) => c.name),
    ...gear.flatMap((s) => [...(s.req && !see(s.req) ? [s.name] : []), ...s.places.filter((p) => p.req && !see(p.req)).map((p) => p.name)]),
    ...(hsr.banners as { name?: string; req?: Req }[]).filter((b) => b.name && !guests.has(b.name) && b.req && !see(b.req, "roster")).map((b) => b.name!),
    ...closed.map((p) => p.title).filter((t) => t.length > 5 && ![...open].some((o) => o.includes(t))),
    ...hsr.guides.guides.filter((g) => g.req && !see(g.req)).flatMap((g) => [g.title, g.summary]),
  ];
}
const story = hsr.progress.points.filter((p) => p.kind === "main").map((p) => p.id);
const PROFILES: [string, Facts, Facts, string[]][] = [
  ["new", {}, {}, []],
  ["midway", finished(lantern.progress, "reef"), finished(hsr.progress, "m1021501"),
    ["ZQANY", "ZQBARE", "ZQCHAPTER", "ZQCRAFT", "ZQFINALE", "ZQHEADING", "ZQINLINE", "ZQKEEPER", "ZQMISSION", "ZQSECTION", "ZQSIDE"]],
  ["finished", finished(lantern.progress, "ending", "either"), finished(hsr.progress, ...story), EVERY],
];

/** Everything a person or a screen reader could get from the page: markup, accessibility tree, title and address. */
async function everything(page: Page): Promise<string> {
  const html = await page.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll("input, select, textarea")].map((e) => (e as HTMLInputElement).value).join(" "));
  return [html, await page.locator("body").ariaSnapshot(), await page.title(), page.url()].join("\n");
}

/** The markup and title of every guide, opened one after another without loading the app again. There are hundreds. */
async function readAll(page: Page, game: string, guides: { id: string }[]): Promise<string> {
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
  }, guides.map((g) => `/${game}/guides/${g.id}`));
  expect(pages.filter((p) => !p.includes("guide-head"))).toEqual([]);
  // Guides the player can read each show their own title, so a page that never changed would be noticed.
  expect(new Set(pages).size).toBeGreaterThan(game === "lanternfall" ? 0 : 20);
  return pages.join("\n");
}

async function search(page: Page, words: string[]): Promise<string> {
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", { name: "Search" });
  let found = "";
  for (const word of words) {
    await input.fill(word);
    found += await page.locator("#hits").innerHTML();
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
      seen += await everything(page);
      for (const chip of await page.locator('main .chips button[aria-pressed="false"]').all()) { await chip.click(); seen += await everything(page); }
      seen += await everything(page);
    }
    seen += await search(page, EVERY);
    // Search snippets may cut a marker short.
    expect(markers(seen).filter((m) => !allowed.some((a) => a.startsWith(m)))).toEqual([]);
    // And what they have reached does show up, so the check above isn't passing on empty pages.
    for (const m of allowed.filter((m) => !["ZQANY"].includes(m) || name === "finished")) expect(markers(seen)).toContain(m);
  });

  test(`${name} profile: no hidden Star Rail names`, async ({ context, request }) => {
    const p = await profile(request, name, { hsr: { ...hsrFacts, "plan/goal/b480-robin": 1, "plan/goal/b480-ellen": 2 } });
    const page = await openAs(context, p);
    const hidden = secrets(hsrFacts);
    let seen = "";
    const paths = ["", "/characters", "/characters/1308", "/characters/1001", "/characters/1005", "/gear/set-117", "/gear/set-314", "/gear/cone-23024",
      "/check", "/farm", "/teams", "/upgrades/1001", "/upgrades/1003", "/upgrades/1308", "/warps", "/pulls", "/news", ...["1498", "1495", "1433", "1441", "1405"].map((n) => `/news/${n}`), "/progress", "/guides"];
    for (const path of paths) {
      await visit(page, `/hsr${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      seen += await everything(page);
    }
    seen += await readAll(page, "hsr", hsr.guides.guides);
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
    const { characters, cones, sets } = zzz.roster as Roster, see = seeFor(zzz.progress, facts);
    const items = (zzz.upgrades as { items: Record<string, { name: string; req?: Req }> }).items;
    const goals = Object.fromEntries((zzz.banners as { id: string }[]).map((b, i) => [`plan/goal/${b.id}`, i + 1]));
    const page = await openAs(context, await profile(request, name, { zzz: { ...facts, ...goals } }));
    const hidden = [
      ...[characters, cones].flatMap((t) => Object.values(t).filter((x) => x.req && !see(x.req, "roster")).map((x) => x.name)),
      ...[sets, items].flatMap((t) => Object.values(t).filter((x) => x.req && !see(x.req)).map((x) => x.name)),
    ];
    let seen = "";
    for (const path of ["", "/agents", "/agents/1191", "/agents/1371", "/agents/1601", "/gear/set-32500", "/gear/set-33100", "/gear/cone-14137", "/check", "/farm", "/teams", "/upgrades/1191", "/upgrades/1371", "/warps", "/pulls", "/news", "/news/266", "/news/1373", "/news/267",
      "/progress", "/guides"]) {
      await visit(page, `/zzz${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      seen += await everything(page);
    }
    seen += await readAll(page, "zzz", zzz.guides.guides);
    seen += await search(page, hidden.slice(0, 80));
    // Names the player may see can hold a hidden one, like Shining Aria. And search covers Star Rail, which has two of the agents as guests.
    const open = [...Object.values(sets).filter((s) => !s.req || see(s.req)), ...Object.values(roster.characters).filter((c) => !c.req)].map((x) => x.name).filter((n) => hidden.some((h) => n.includes(h)));
    const text = open.reduce((all, n) => all.replaceAll(n, ""), seen.replaceAll("&amp;", "&"));
    expect(open.length).toBeLessThan(4);
    // Names are matched as whole words, because some are ordinary words or part of another agent's name.
    const said = (n: string): boolean => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^$()|[\]{}\\/]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(text);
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
    for (const path of ["", "/map", "/map/graves", "/map/graves/am", "/map/legends/buffalo", "/checklist", "/wildlife", "/wildlife/bear", "/wildlife/armadillo", "/sync", "/progress", "/guides", ...rdr2.guides.guides.map((g) => `/guides/${g.id}`)]) {
      await visit(page, `/rdr2${path}`);
      await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
      await page.waitForTimeout(50); // The list on the map page is drawn once it's opened.
      seen += await everything(page);
    }
    seen += await search(page, LATER);
    const text = seen.replaceAll("&amp;", "&"), hidden = [...LATER, ...titles];
    if (p("c6m21")) expect(LATER.filter((n) => !text.includes(n))).toEqual([]);
    else {
      expect(hidden.length).toBeGreaterThan(40);
      expect(hidden.filter((n) => text.includes(n))).toEqual([]);
    }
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
