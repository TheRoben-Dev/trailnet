import type { Facts } from "@core/types";
import { describe, expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { chanceText, refined, slug, split } from "./drops";
import type { Files, Profile, RawLive, View } from "./types";
import { accountId, entities, left, makeView, masteryRank, nodeKey, OFFICIAL, OPERATOR, ownKey, rankKey, rankName, rankOf, skillKey, spotKey, startOf } from "./view";

const files = published("games/warframe"), raw = files as unknown as Files;
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const id = (name: string): string => raw.mastery.items.find((i) => i.name === name)!.id;
const NOW = Date.parse("2026-12-24T12:00:00Z"), MIN = 60_000;
const NEW: Facts = {}, WAR = finished(files.progress, "q18"), ALL = finished(files.progress, ...files.progress.points.map((p) => p.id));

const fissure = (n: string, node: string, more: object = {}) => ({ id: n, node, mission: "MT_CAPTURE", tier: 1, hard: false, storm: false, from: NOW - MIN, until: NOW + 30 * MIN, ...more });
const live: RawLive = {
  fissures: [fissure("a", "SolNode2"), fissure("b", "SolNode310", { tier: 6 }), fissure("c", "SolNode58", { hard: true, tier: 4 }), fissure("d", "SolNode2", { until: NOW }), fissure("e", "SolNode2", { from: NOW + 1 }),
    fissure("f", "CrewBattleNode512", { storm: true, mission: null }), fissure("g", "NoSuchNode")],
  sortie: { boss: "SORTIE_BOSS_KRIL", from: 0, until: NOW + MIN, missions: [{ node: "SolNode300", mission: "MT_NEW_THING", modifier: "SORTIE_MODIFIER_LOW_ENERGY" }] },
  archon: { boss: "SORTIE_BOSS_AMAR", from: 0, until: NOW + MIN, missions: [{ node: "SolNode16", mission: "MT_INTEL", modifier: null }] },
  trader: { node: "PlutoHUB", from: NOW - MIN, until: NOW + MIN, stock: [[id("Prisma Skana"), 510, 175000], ["00000000", 1, 1]] },
};

describe("what a profile may see", () => {
  const everything = (facts: Facts): string => {
    const v = view(facts), see = seeFor(files.progress, facts), names = [...Object.keys(raw.drops.items), ...raw.drops.places.map((p) => split(p).name)];
    const { drops, ...rest } = v;
    return JSON.stringify([rest, v.live(live, NOW), entities(files).filter((e) => see(e.req, e.scope)), drops.worth(), names.map((n) => [drops.thing(slug(n)), drops.place(slug(n))]), drops.search("a"), drops.search("e")]);
  };
  const secrets = ["Umbra", "Sirocco", " Prism\"", "Lua", "Kuva Fortress", "Zariman", "Höllvania", "Fornax", "Perita", "Archon", "Caliban Systems", "Coda ", "Legacyte", "Sanctum", "Drifter"];
  it("keeps places, weapons and hunts out until their quest is done", () => {
    const fresh = everything(NEW);
    expect(secrets.filter((s) => fresh.includes(s))).toEqual([]);
    const later = everything(WAR);
    expect(secrets.filter((s) => later.includes(s))).toEqual(["Umbra", "Sirocco", " Prism\"", "Lua", "Kuva Fortress", "Archon", "Caliban Systems"]);
    const all = everything(ALL);
    expect(secrets.filter((s) => !all.includes(s) && !["Zariman", "Drifter", "Sanctum", "Legacyte", "Fornax", "Perita"].includes(s))).toEqual([]);
  });
  it("counts what is hidden", () => {
    const amps = view(NEW).groups.find((g) => g.id === "amp")!;
    expect([amps.items.length, amps.hidden > 5]).toEqual([0, true]);
    expect(view(ALL).groups.every((g) => g.hidden === 0) && view(ALL).hiddenSpots === 0).toBe(true);
  });
  it("shows what the player has, whatever the story says", () => {
    const v = view({ [rankKey(id("Sirocco"))]: 12, [nodeKey("SolNode304")]: 1 });
    expect(v.item(id("Sirocco"))!.have).toBe(12);
    expect(v.systems.some((s) => s.spots.some((n) => n.tag === "SolNode304"))).toBe(raw.nodes.nodes.SolNode304!.exp > 0);
  });
});

describe("mastery", () => {
  it("follows the game's own steps", () => {
    expect([rankOf(900_000, 200, 30), rankOf(899_999, 200, 30), rankOf(450_000, 100, 30), rankOf(800_000, 100, 40), rankOf(9e9, 100, 30), rankOf(0, 200, 30)]).toEqual([30, 29, 30, 40, 30, 0]);
    expect([0, 2499, 2500, 10_000, 2_249_999, 2_250_000, 2_397_500].map(masteryRank)).toEqual([0, 0, 1, 2, 29, 30, 31]);
    for (const r of [1, 17, 30, 31, 34]) expect([masteryRank(startOf(r)), masteryRank(startOf(r) - 1)]).toEqual([r, r - 1]);
    expect([rankName(30), rankName(32)]).toEqual(["Mastery Rank 30", "Legendary 2"]);
  });
  it("adds up things, places and intrinsics", () => {
    const exp = raw.nodes.nodes.SolNode27!.exp;
    const v = view({ [ownKey(id("Ash"))]: true, [rankKey(id("Braton"))]: 10, [spotKey("SolNode27")]: 1, [nodeKey("SolNode27")]: 2, [skillKey("LPS_GUNNERY")]: 3 });
    expect(v.points).toBe(6000 + 1000 + exp * 2 + 4500);
    expect(view({ [ownKey(id("Kuva Bramma"))]: true }).points).toBe(4000);
    expect(view({}).points).toBe(0);
  });
  it("never counts a thing twice when it's ticked and synced", () => {
    expect(view({ [ownKey(id("Ash"))]: true, [rankKey(id("Ash"))]: 30 }).points).toBe(6000);
    expect(view({ [rankKey(id("Ash"))]: 30 }).item(id("Ash"))).toMatchObject({ done: true, synced: true });
  });
});

describe("a profile from the game", () => {
  const profile: Profile = {
    name: "MadeUp", rank: 4, xp: { [id("Excalibur")]: 900_000, [id("Volt")]: 400_000, ffffffff: 100 }, nodes: { SolNode27: 3, NoSuchNode: 1, SolNode450: 1 },
    skills: { LPS_PILOTING: 3 }, operator: true, fetchedAt: "2026-12-24T12:00:00Z",
  };
  it("becomes facts, and takes back what it no longer says", () => {
    const facts = { [rankKey(id("Ash"))]: 12, [ownKey(id("Ash"))]: true }, read = view(facts).read(profile);
    expect(read).toEqual({
      [rankKey(id("Ash"))]: null, [rankKey(id("Excalibur"))]: 30, [rankKey(id("Volt"))]: 20, [nodeKey("SolNode27")]: 3, [nodeKey("SolNode450")]: 1, [skillKey("LPS_PILOTING")]: 3, [OFFICIAL]: 4, [OPERATOR]: 1,
    });
  });
  it("proves quests, and only offers them", () => {
    const v = view({ [nodeKey("SolNode450")]: 1, "steam/achievement_175": "2026-01-01T00:00:00Z" });
    expect(v.proof()).toEqual({ titles: ["Heart of Deimos", "Saya's Vigil"], ids: ["q01", "q02", "q06", "s01"] });
    expect(view({ [OPERATOR]: 1 }).proof().ids).toEqual(["q01", "q02", "q07", "q08", "q09"]);
    expect(view({ ...WAR, [OPERATOR]: 1 }).proof().ids).toEqual([]);
    // A tick made by hand on the star chart is no proof.
    expect(view({ [spotKey("SolNode450")]: 1 }).proof().ids).toEqual([]);
  });
  it("finds the account id in what was pasted", () => {
    const one = "0123456789abcdef01234567", two = "76543210fedcba9876543210";
    expect(accountId(` ${one} `)).toBe(one);
    expect(accountId(`{"clan":"${two}","user_id":"${one}","x":1}`)).toBe(one);
    expect(accountId(`12.3 Sys [Info]: Logged in Made Up (${one})`)).toBe(one);
    expect([accountId(`${one} ${two}`), accountId(`${one}ab`), accountId("MadeUp"), accountId("")]).toEqual([null, null, null, null]);
  });
});

describe("live", () => {
  it("shows what is running, and only counts the rest", () => {
    const now = view(NEW).live(live, NOW);
    expect(now.fissures.map((f) => [f.id, f.tier, f.mode])).toEqual([["a", "Lith", "normal"], ["c", "Axi", "steel"], ["f", "Lith", "storm"]]);
    expect([now.hidden, now.archon, now.sortie!.missions[0]!.place]).toEqual([2, "beyond", "A place beyond your trail"]);
    expect(now.sortie!.missions[0]!.mission).toBe("New thing");
    expect(now.trader!.stock.map((s) => [s.item.name, s.ducats])).toEqual([["Prisma Skana", 510]]);
    expect(view(ALL).live(live, NOW)).toMatchObject({ hidden: 1, archon: { missions: [{ modifier: null }] } });
  });
  it("lets everything go once it has ended", () => {
    expect(view(ALL).live(live, NOW + 60 * MIN)).toEqual({ fissures: [], hidden: 0, sortie: null, archon: null, trader: null });
  });
  it("says how long", () => {
    expect([1, 42 * MIN, 60 * MIN, 185 * MIN, 700 * MIN, 3 * 1440 * MIN].map((t) => left(NOW + t, NOW))).toEqual(["1 min", "42 min", "1 h", "3 h 5 min", "11 h", "3 days"]);
  });
});

describe("drops", () => {
  const { drops } = view(ALL);
  it("finds things and places by any part of their name", () => {
    const found = drops.search("rhino chassis");
    expect(found.things.map((t) => t.name)).toEqual(["Rhino Prime Chassis Blueprint"]);
    expect(drops.search("apollodorus").places).toEqual([{ name: "Apollodorus (Survival), Mercury", to: "/warframe/drops/place/apollodorus-survival-mercury", about: "3 rotations" }]);
    expect(drops.search("  ")).toEqual({ things: [], places: [] });
  });
  it("gives every address a page, both ways", () => {
    const names = [...Object.keys(raw.drops.items)];
    expect(new Set(names.map(slug)).size).toBe(names.length);
    for (const n of names) for (const l of drops.thing(slug(n))!.lines) expect(drops.place(l.to.split("/").pop()!)!.parts.some((p) => p.lines.some((x) => x.name === n))).toBe(true);
  });
  it("puts what drops now before the vault", () => {
    for (const n of Object.keys(raw.drops.items)) {
      const states = drops.thing(slug(n))!.lines.map((l) => l.relic === "vaulted");
      expect(states).toEqual([...states].sort((a, b) => Number(a) - Number(b)));
    }
  });
  it("recommends open relics with missing parts, until they're mastered", () => {
    const worth = drops.worth();
    expect(worth.length).toBeGreaterThan(0);
    expect(worth.every((r) => drops.thing(slug(r.name)) !== null)).toBe(true);
    const done = view({ ...ALL, ...Object.fromEntries(raw.mastery.items.map((i) => [ownKey(i.id), true])) });
    expect(done.drops.worth()).toEqual([]);
  });
  it("works out refined relics, and chances in words", () => {
    expect([refined(25.33, "Radiant"), refined(11, "Flawless"), refined(2, "Radiant"), refined(50, "Radiant")]).toEqual([16.67, 17, 10, 50]);
    expect([100, 25.33, 7.69, .5].map(chanceText)).toEqual(["Always", "25%, about 1 in 4", "7.7%, about 1 in 13", "0.50%, about 1 in 200"]);
  });
});

it("works without any data", () => {
  const empty = { ...files, mastery: { ...raw.mastery, items: [] }, nodes: { nodes: {}, missions: {}, modifiers: {}, bosses: {} }, drops: { modified: null, places: [], items: {}, ahead: { places: {}, items: {} } } };
  const v = makeView(empty, { see: () => true, facts: {} });
  expect([v.points, v.drops.known, v.systems.length]).toEqual([0, false, 0]);
  expect(v.live(live, NOW).hidden).toBe(5);
});
