import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { finished, published, seeFor } from "../../../web/tests/data";
import { pack, type Account } from "./showcase";
import { kit } from "./upgrade";
import { makeView } from "./view";

const files = published("games/zzz");
const story = finished(files.progress, ...files.progress.points.map((p) => p.id));
const view = (facts: Facts) => makeView(files, { see: seeFor(files.progress, facts), facts, revealed: new Set() });
const real = view({ ...story, ...pack(files.showcase as Account) }), up = real.upgrades!;
const cost = up.character("1191")!, fresh = kit.current(view(story).characters.get("1191")!, cost);

describe("what an upgrade costs", () => {
  it("adds up an agent from level 1 to the end", () => {
    const goal = kit.reachable({ now: fresh, goal: kit.preset("all", fresh, cost) }, cost).goal, all = kit.need(up, cost, fresh, goal);
    expect(all.exp).toBe(900_000);
    // Promotions 800,000, five skills 2,500,000 and the Core Skill 405,000.
    expect(Object.fromEntries(all.items)).toEqual({
      10: 3_705_000, 100211: 4, 100221: 32, 100231: 30, 100112: 25, 100122: 75, 100132: 250, 100941: 5, 110501: 60, 110001: 9,
    });
  });
  it("costs the same in one go or in steps", () => {
    const go = (which: "all" | "middle") => kit.reachable({ now: fresh, goal: kit.preset(which, fresh, cost) }, cost).goal;
    const whole = kit.need(up, cost, fresh, go("all")), first = kit.need(up, cost, fresh, go("middle")), second = kit.need(up, cost, go("middle"), go("all"));
    for (const [id, n] of whole.items) expect((first.items.get(id) ?? 0) + (second.items.get(id) ?? 0), id).toBe(n);
  });
  it("only asks for what's missing after an import", () => {
    const now = kit.current(real.characters.get("1191")!, cost);
    expect([now.level, now.ascension, now.nodes["0"], now.nodes["2"]]).toEqual([60, 5, 11, 8]);
    expect(kit.stops(up, kit.need(up, cost, now, { ...now }), {})).toEqual([]);
  });
  it("knows which levels go with which promotion", () => {
    expect([1, 10, 11, 20, 50, 51, 60].map(kit.least)).toEqual([0, 0, 1, 1, 4, 5, 5]);
  });
});
