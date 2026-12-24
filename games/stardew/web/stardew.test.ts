import type { Facts } from "@core/types";
import { deflateSync } from "node:zlib";
import { expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { madeUpFarm, type MadeUpFarm } from "../../../web/tests/stardew-save";
import { dayName, daysUntil, harvest, weekday } from "./calc";
import { readFarm, unpack } from "./save";
import { hours, todos } from "./todos";
import type { Crop, Farm, View } from "./types";
import { biting, birthdays, entities, forget, forSale, gotKey, heartsKey, makeView, nextBundle, slotKey } from "./view";

const files = published("games/stardew"), NOBODY: ReadonlySet<string> = new Set();
const view = (facts: Facts = {}, revealed = NOBODY): View => makeView(files, { see: seeFor(files.progress, facts), facts, revealed });
const farm = (more: Partial<MadeUpFarm> = {}): Farm => readFarm(madeUpFarm({ farmers: [{ name: "Made-up" }], ...more }))!;
/** The facts after loading a farm, as the app would keep them. */
const loaded = (from: Farm, before: Facts = {}): Facts => Object.fromEntries(Object.entries({ ...before, ...view(before).bringIn(from, from.farmers[0]!).changes }).filter(([, v]) => v !== null));
const everything = finished(files.progress, ...files.progress.points.map((p) => p.id));

const MIRA = {
  name: "Mira & Co", shipped: { "24": 15, "(O)188": 2, "190": 0 }, fish: ["145", "143"], cooked: ["194"], crafted: { Chest: 4, Scarecrow: 0 }, friends: { Haley: 1010, Krobus: 260, Nobody: 9000 },
  mail: ["canReadJunimoText", "ccVault", "CF_Fair"], levels: [10, 5, 4, 3, 2] as [number, number, number, number, number], kills: { "Green Slime": 42, Fly: 90, Unicorn: 3 }, deepest: 125, mastery: 20,
};

it("reads a save, and nothing that only looks like it", () => {
  const f = farm({ name: "Willow <1>", season: "fall", day: 16, year: 3, farmers: [MIRA, { name: "Second" }, { name: "" }], museum: ["80", "(O)96"], walnuts: 12, buildings: ["Earth Obelisk", "Gold Clock"], bundles: { 0: [true, false, true, true, true] } });
  expect(f).toMatchObject({ name: "Willow <1>", season: "fall", day: 16, year: 3, version: "1.6.15", museum: ["80", "96"], walnuts: 12, buildings: ["Barn", "Earth Obelisk", "Gold Clock"], perfect: false, bundles: { 0: [true, false, true, true, true] } });
  expect(f.farmers.map((x) => x.name)).toEqual(["Mira & Co", "Second"]);
  expect(f.farmers[0]).toMatchObject({ shipped: ["24", "188"], fish: ["145", "143"], cooked: ["194"], crafted: ["Chest"], levels: [10, 5, 4, 3, 2], deepest: 125, mastery: 20 });
});

it("reads a packed save, and refuses other files", async () => {
  const xml = madeUpFarm({ farmers: [{ name: "Made-up" }] });
  expect(readFarm(await unpack(deflateSync(Buffer.from(xml))))?.farmers[0]?.name).toBe("Made-up");
  expect(readFarm(await unpack(Buffer.from(`\uFEFF${xml}`)))).not.toBeNull();
  for (const other of ["", "{}", "<Farmer><name>Me</name></Farmer>", "<SaveGame></SaveGame>", xml.slice(0, 900)]) expect(readFarm(other)).toBeNull();
  await expect(unpack(new Uint8Array([0x78, 1, 2, 3]))).rejects.toThrow();
});

it("fills the pages in from a save", () => {
  const v = view(loaded(farm({ name: "Willow", season: "fall", day: 16, year: 3, farmers: [MIRA], museum: ["96"] })));
  expect(v.farm).toMatchObject({ name: "Willow", farmer: "Mira & Co" });
  expect(v.now).toMatchObject({ season: "fall", day: 16, year: 3 });
  expect(v.groups.map((g) => [g.id, g.done])).toEqual([["ship", 2], ["fish", 2], ["museum", 1], ["cook", 1], ["craft", 1]]);
  expect(v.people.find((p) => p.name === "Haley")!.have).toBe(4);
  expect(v.hunts.find((h) => h.id === "Slimes")).toMatchObject({ have: 42, goal: 1000 });
  expect(v.hunts.find((h) => h.id === "Insects")).toMatchObject({ have: 80, goal: 80 });
  expect(v.drops.filter((d) => d.got).map((d) => d.id)).toEqual(["CF_Fair"]);
  expect(v.parts.find((p) => p.id === "levels")!.have).toBe(24);
  expect(v.percent).toBeGreaterThan(0);
});

it("keeps every fact short enough to store", () => {
  const all = (files.valley as { things: { group: string; code: string }[] }).things, codes = (g: string): string[] => all.filter((t) => t.group === g).map((t) => t.code);
  const mixed = Object.fromEntries(Array.from({ length: 31 }, (_, n) => [`Pantry/${n}`, `A made-up bundle ${n}/O 495 30/${"24 5 2 ".repeat(9).trim()}/0/4//Shown`]));
  const facts = loaded(farm({ farmers: [{ ...MIRA, shipped: Object.fromEntries(codes("ship").map((c) => [c, 1])), fish: codes("fish"), crafted: Object.fromEntries(codes("craft").map((c) => [c, 1])) }], mixed }));
  for (const [key, value] of Object.entries(facts)) expect(String(value).length, key).toBeLessThanOrEqual(2000);
  expect(view(facts).rooms.flatMap((r) => r.bundles)).toHaveLength(31);
});

it("shows a farm's own mixed bundles", () => {
  const v = view(loaded(farm({ mixed: { "Pantry/0": "Invented Crops/O 495 30/24 2 2 -5 1 0 99999 1 0/0/2//Shown", "Vault/23": "2,500g/O 220 3/-1 2500 2500/4///Shown" }, bundles: { 0: [true, false, true, true], 23: [false, true] } })));
  const [pantry, vault] = v.rooms;
  expect(v.remixed).toBe(true);
  expect(pantry!.bundles).toMatchObject([{ name: "Invented Crops", need: 2, have: 2, done: true, slots: [{ name: "Parsnip", count: 2, quality: "gold", got: true }, { name: "Any egg", got: false }, { name: "Something TrailNet can't name", got: true }] }]);
  expect(vault!.bundles).toMatchObject([{ gold: 2500, done: false, slots: [{ name: "2,500 g" }] }]);
});

it("lets a tick by hand win, until a save says something newer", () => {
  const parsnip = view().named("Parsnip")!.id, bean = view().named("Green Bean")!.id, haley = view().people.find((p) => p.name === "Haley")!.id, f = farm({ farmers: [MIRA] });
  const facts = { ...loaded(f), [gotKey("ship", parsnip)]: false, [gotKey("ship", bean)]: true, [heartsKey(haley)]: 9, [slotKey("0", 1)]: true };
  expect([view(facts).thing(parsnip)!.got, view(facts).person(haley)!.have]).toEqual([false, 9]);
  const again = view(loaded(f, facts));
  expect([again.thing(parsnip)!.got, again.thing(bean)!.got, again.person(haley)!.have]).toEqual([true, true, 4]);
  expect(again.rooms.flatMap((r) => r.bundles).find((b) => b.id === "0")!.have).toBe(1);
});

it("offers the story a save proves, and only what isn't marked yet", () => {
  const f = farm({ year: 3, walnuts: 100, farmers: [{ ...MIRA, deepest: 220, mail: [...MIRA.mail, "HasRustyKey", "Visited_Island"] }] });
  expect(view().bringIn(f, f.farmers[0]!).story).toEqual(["s01", "s02", "s03", "s04", "s11", "s06", "s07", "s09", "w01", "w02", "w04"]);
  expect(view(finished(files.progress, "s03")).bringIn(f, f.farmers[0]!).story).not.toContain("s03");
  const first = farm();
  expect(view().bringIn(first, first.farmers[0]!).story).toEqual(["s01"]);
});

it("forgets a farm, and keeps the story", () => {
  const facts: Facts = { ...loaded(farm({ farmers: [MIRA] })), "q/s01": true, "ach/a0": true, "got/ship/x": true };
  expect(Object.keys(facts).filter((k) => !(k in forget(facts))).sort()).toEqual(["ach/a0", "q/s01"]);
});

it("leaves out facts it can't read", () => {
  const v = view({ "save/farm": "{", "save/ship": 5, "save/room/00": "[1,[2],null]", "save/bundles": ":,x", "now/day": 99, "now/season": "autumn", "hearts/x": "many" });
  expect(v).toMatchObject({ farm: null, now: { season: "spring", day: 28, year: 1 }, remixed: false });
  expect(v.rooms.length).toBeGreaterThan(5);
});

it("counts days until harvest", () => {
  const crop = (more: Partial<Crop>): Crop => ({ id: "x", code: "1", name: "X", image: "", seasons: ["spring"], days: 4, again: 0, price: 35, harvest: 1, seed: 20, shop: "", trellis: false, ...more });
  expect(harvest(crop({}), { season: "spring", day: 1 }, 0, 1)).toMatchObject({ grow: 4, ripe: 5, harvests: 6, gold: 90, lastDay: 24 });
  expect(harvest(crop({}), { season: "spring", day: 25 }, 0, 1)).toBeNull();
  expect(harvest(crop({}), { season: "summer", day: 1 }, 0, 1)).toBeNull();
  // A strawberry from the festival bears twice.
  expect(harvest(crop({ days: 8, again: 4, price: 120, seed: 100 }), { season: "spring", day: 13 }, 0, 1)).toMatchObject({ ripe: 21, harvests: 2, gold: 140 });
  // Corn stands through two seasons, and speed is rounded in the player's favour.
  expect(harvest(crop({ seasons: ["summer", "fall"], days: 14, again: 4, price: 50, seed: 150 }), { season: "summer", day: 1 }, 0.1, 1.1)).toMatchObject({ grow: 12, harvests: 11, gold: 11 * 55 - 150 });
  expect([dayName("summer", 30), weekday(13), daysUntil({ season: "winter", day: 27 }, "spring", 2)]).toEqual(["fall 2", "Saturday", 3]);
  expect([hours("6:00 AM – 2:00 AM"), hours("12:00 PM – 4:00 PM"), hours("6:00 AM – 12:00 AM")]).toEqual(["All day", "noon to 4 pm", "6 am to midnight"]);
});

it("says what's worth doing before the season ends", () => {
  const day = (season: string, d: number, rain = false): View => view({ "now/season": season, "now/day": d, "now/rain": rain });
  expect(birthdays(day("spring", 13), 3).map((b) => [b.person.name, b.days])).toEqual([["Haley", 1]]);
  const list = todos(day("spring", 13)).map((t) => t.title);
  expect(list[0]).toBe("Haley's birthday is tomorrow");
  expect(list).toContain("Plant cauliflower by spring 16");
  expect(todos(day("spring", 17)).map((t) => t.title)).not.toContain("Plant cauliflower by spring 16");
  expect(biting(day("spring", 13)).map((t) => t.name)).not.toContain("Catfish");
  expect(biting(day("spring", 13, true)).map((t) => t.name)).toContain("Catfish");
  expect(nextBundle(view({ [slotKey("13", 0)]: true, [slotKey("13", 1)]: true, [slotKey("13", 2)]: true }).rooms)).toMatchObject({ id: "13", have: 3 });
});

it("hides people, places and things until then", () => {
  const said = (facts: Facts): string => JSON.stringify(view(facts));
  const secrets = ["Kent", "Krobus", "Leo", "Ginger Island", "Mr. Qi", "Poi", "Mini-Forge", "Sandy", "Golden walnuts"];
  expect(secrets.filter((s) => said({}).includes(s))).toEqual([]);
  expect(secrets.filter((s) => !said(everything).includes(s))).toEqual([]);
  const first = view(), last = view(everything);
  expect(first.strangers).toBe(5);
  expect(first.group("ship").total).toBe(last.group("ship").things.length);
  expect(last.hiddenParts + last.hiddenHunts + last.hiddenDrops + last.strangers).toBe(0);
  expect(entities(files).filter((e) => e.name === "Leo")[0]!.req).toBe("s07");
});

it("waits for the second year with who comes and what's sold then", () => {
  const at = (facts: Facts): View => view({ "now/season": "spring", "now/day": 1, ...facts }), names = (v: View): string[] => birthdays(v, 5).map((b) => b.person.name);
  expect([names(at({})), at({}).strangers, todos(at({})).map((t) => t.title).join()]).toEqual([[], 5, expect.not.stringContaining("Kent")]);
  expect([names(at({ "now/year": 2 })), names(at(finished(files.progress, "s11")))]).toEqual([["Kent"], ["Kent"]]);
  const sold = (v: View): string[] => v.crops.filter((c) => c.seasons.includes("spring") && forSale(v, c, v.now)).map((c) => c.name);
  expect(sold(at({}))).toEqual(["Parsnip", "Green Bean", "Cauliflower", "Potato", "Kale"]);
  expect(sold(at({ "now/year": 2 }))).toContain("Garlic");
  expect(sold(at(finished(files.progress, "s03")))).toContain("Rhubarb");
  // A seed that nobody sells is never advice, in any year.
  const broccoli = at({ "now/year": 9 }).crops.find((c) => c.name === "Broccoli")!;
  expect([broccoli.seed, forSale(at({}), broccoli, { season: "fall", day: 1 })]).toEqual([null, false]);
});

it("opens a moment with somebody once the hearts are there, or when asked", () => {
  const haley = view().people.find((p) => p.name === "Haley")!, open = (v: View): number => v.person(haley.id)!.events.filter((e) => e.what).length;
  expect(open(view())).toBe(0);
  expect(open(view({ [heartsKey(haley.id)]: haley.events[0]!.hearts }))).toBe(1);
  expect(open(view({}, new Set([haley.events[1]!.key])))).toBe(1);
});
