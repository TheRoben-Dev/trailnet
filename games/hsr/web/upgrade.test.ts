import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { finished, published, seeFor } from "../../../web/tests/data";
import { pack, type Account } from "./showcase";
import { isHidden, type SafeCharacter } from "./types";
import { dropKey, fill, haveKey, powerFor, unlock, type Plan, type Stage } from "../../shared/web/upgrade";
import { kit } from "./upgrade";
import { makeView, ownKey } from "./view";

const { current, least, loadPlan, need, opensAt, preset, reachable, savePlan, stops } = kit;
const files = published("games/hsr");
const story = finished(files.progress, ...files.progress.points.filter((p) => p.kind === "main").map((p) => p.id));
const view = (facts: Facts) => makeView(files, { see: seeFor(files.progress, facts), facts, revealed: new Set() });
const real = view({ ...story, ...pack(files.realShowcase as Account) });
const up = real.upgrades!;
const plain = view(story);
const cost = up.character("1308")!, fresh = current(plain.characters.get("1308")!, cost);
const costs = (now: Stage, goal: Stage) => need(up, cost, now, reachable({ now, goal }, cost).goal);

describe("what an upgrade costs", () => {
  it("adds up a 5-star character from level 1 to the end", () => {
    const { items, exp } = costs(fresh, preset("all", fresh, cost));
    expect(exp).toBe(5_797_920);
    // Ascensions 308,000 and traces 3,000,000, then a tenth of the EXP.
    expect(items.get("2")).toBe(308_000 + 3_000_000 + 579_792);
    // Trace materials 18, 69 and 139, 65 from the Stagnant Shadow, 12 from the boss, 8 Tracks of Destiny.
    expect(["110221", "110222", "110223", "110414", "110504", "241"].map((id) => items.get(id))).toEqual([18, 69, 139, 65, 12, 8]);
    // Enemy drops: 15 of each for the ascensions, the rest for traces.
    expect(["114001", "114002", "114003"].map((id) => items.get(id))).toEqual([56, 71, 73]);
  });
  it("adds a light cone with the curve of its rarity", () => {
    const now = { ...fresh, cone: { id: "23024", level: 1, ascension: 0 } };
    const all = preset("all", now, cost), only = { ...now, cone: all.cone };
    const { coneExp, items } = costs(now, only);
    expect(coneExp).toBe(up.coneExp["5"]!.reduce((a, b) => a + b, 0));
    expect(items.get("2")).toBe(385_000 + coneExp / 2);
  });
  it("costs the same in one go or in steps", () => {
    const all = reachable({ now: fresh, goal: preset("all", fresh, cost) }, cost).goal, half = reachable({ now: fresh, goal: preset("middle", fresh, cost) }, cost).goal;
    const whole = need(up, cost, fresh, all), first = need(up, cost, fresh, half), second = need(up, cost, half, all);
    for (const [id, n] of whole.items) expect((first.items.get(id) ?? 0) + (second.items.get(id) ?? 0)).toBe(n);
  });
  it("needs nothing for someone who is finished, and only what's missing for an import", () => {
    const done = real.characters.get("1308")!, now = current(done, cost);
    expect(now.nodes["002"]).toBe(10);
    expect(stops(up, costs(now, { ...now }), {})).toEqual([]);
    const mei = real.characters.get("1303")!, hers = up.character("1303")!, at = current(mei, hers);
    expect([at.nodes["001"], at.nodes["002"], at.nodes["103"], at.nodes["207"], at.nodes["205"]]).toEqual([5, 7, 0, 1, 0]);
  });
});

describe("goals", () => {
  it("knows which levels go with which ascension", () => {
    expect([1, 20, 21, 30, 31, 70, 71, 80].map(least)).toEqual([0, 0, 1, 1, 2, 5, 6, 6]);
    expect([0, 1, 2, 6].map(opensAt)).toEqual([1, 20, 30, 70]);
  });
  it("raises the level when a trace needs a later ascension, and says so", () => {
    const goal = { ...fresh, level: 40, nodes: { ...fresh.nodes, "002": 10 } };
    const r = reachable({ now: fresh, goal }, cost);
    expect([r.raised, r.goal.level, r.goal.ascension]).toEqual([true, 70, 6]);
    expect(reachable({ now: fresh, goal: { ...fresh, level: 40 } }, cost)).toMatchObject({ raised: false, goal: { level: 40, ascension: 2 } });
  });
  it("never goes below where the character is", () => {
    const now = preset("all", fresh, cost);
    expect(reachable({ now, goal: fresh }, cost).goal).toMatchObject({ level: 80, ascension: 6, nodes: now.nodes });
  });
  it("takes one ascension at a time", () => {
    const now = { ...fresh, level: 50, ascension: 3 };
    // Ascensions 3 to 6 take 3, 7, 20 and 35 of these.
    expect(costs(now, preset("next", now, cost)).items.get("110414")).toBe(7);
    expect(preset("next", now, cost)).toMatchObject({ level: 50, ascension: 4 });
  });
  it("unlocks what's there first", () => {
    expect(unlock(["a", "b", "c"], 2, new Set(["c"]))).toEqual({ a: 1, b: 0, c: 1 });
  });
  it("keeps the goal but not the starting point when a newer import arrives", () => {
    const facts = pack(files.realShowcase as Account), later = pack({ ...(files.realShowcase as Account), fetchedAt: "2027-01-01T00:00:00Z" });
    const who = (f: Facts): SafeCharacter => view({ ...story, ...f }).characters.get("1303")!;
    const c = up.character("1303")!, now = current(who(facts), c);
    const plan: Plan = { now: { ...now, nodes: { ...now.nodes, "001": 1 } }, goal: preset("all", now, c) };
    const saved = savePlan(plan, who(facts));
    expect(saved.length).toBeLessThan(2000);
    expect(loadPlan(saved, who(facts), c).now.nodes["001"]).toBe(1);
    expect(loadPlan(saved, who(later), c)).toMatchObject({ now: { nodes: { "001": 5 } }, goal: { nodes: { "001": 6 } } });
    expect(loadPlan("{broken", who(facts), c).goal.level).toBe(80);
  });
  it("still reads characters imported before trace levels were kept", () => {
    const [key, value] = Object.entries(pack(files.realShowcase as Account)).find(([k]) => k === "show/1308")!;
    const old = JSON.stringify((JSON.parse(value as string) as unknown[]).slice(0, 8));
    const c = view({ ...story, [key]: old }).characters.get("1308")!;
    expect(c.shown).toMatchObject({ level: 80, levels: {} });
    expect(current(c, cost).nodes).toMatchObject({ "002": 1, "201": 1 });
  });
});

describe("materials and Trailblaze Power", () => {
  it("turns spare low tiers into higher ones, never the other way", () => {
    expect(fill([2, 3, 4], [11, 3, 0], [3, 3])).toEqual([0, 0, 3]);
    expect(fill([5, 0, 0], [0, 9, 9], [3, 3])).toEqual([5, 0, 0]);
  });
  it("estimates power from counted drops", () => {
    expect(powerFor([10], [0], [], [2], 30)).toBe(150);
    expect(powerFor([10], [0], [], [0], 30)).toBeNull();
    expect(powerFor([10], [0], [], [2], 0)).toBeNull();
    // Nine low ones make one high one, so nine of those needed is 81 low ones.
    expect(powerFor([0, 0, 9], [0, 0, 0], [3, 3], [9, 0, 0], 10)).toBe(90);
    // High ones can't stand in for low ones.
    expect(powerFor([9, 0, 0], [0, 0, 0], [3, 3], [1, 0, 5], 10)).toBe(90);
  });
  it("says nothing about power until the player counted some runs", () => {
    const needed = costs(fresh, preset("all", fresh, cost));
    expect(stops(up, needed, {}).every((s) => s.power === null)).toBe(true);
    const shadow = stops(up, needed, { [dropKey("shadow", "power")]: 60, [dropKey("shadow", 0)]: 10, [haveKey("110414")]: 5 }).find((s) => s.kind === "shadow")!;
    expect(shadow).toMatchObject({ runs: 12, power: 360, rows: [{ need: 65, have: 5, missing: 60 }] });
  });
  it("counts any mix of EXP items", () => {
    const needed = { items: new Map<string, number>(), exp: 40_000, coneExp: 0, coneRarity: 0 };
    const [stop] = stops(up, needed, { [haveKey("213")]: 1, [haveKey("212")]: 3 });
    expect(stop!.rows[0]).toMatchObject({ id: "213", need: 2, missing: 1 });
    expect(stops(up, needed, { [haveKey("211")]: 40 })[0]).toMatchObject({ done: true, power: 0 });
  });
  it("hides materials the player hasn't reached, even for a character they own", () => {
    const items = view({ [ownKey("1308")]: true }).upgrades!.items;
    expect(isHidden(items.get("110414")!.name)).toBe(true);
    expect(items.get("213")!.name).toBe("Traveler's Guide");
    expect(items.get("213")!.places.every(isHidden)).toBe(true);
  });
});
