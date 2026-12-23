import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { finished, published, seeFor } from "../../../web/tests/data";
import { pack, type Account } from "./showcase";
import { FIT, jobOf, link, Planner, type Squad, type Wishes } from "./teams";
import type { View } from "./types";
import { makeView, ownKey } from "./view";

const files = published("games/zzz");
const DONE = finished(files.progress, ...files.progress.points.map((p) => p.id));
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts, revealed: new Set() });
const own = (...ids: string[]): Record<string, true> => Object.fromEntries(ids.map((id) => [ownKey(id), true as const]));
const everyone = [...view(DONE).characters.keys()];
const FREE: Wishes = { skip: new Set(), include: null };
const ids = (squads: (Squad | null)[]): string[] => squads.flatMap((s) => s?.picks.map((p) => p.id) ?? []);

describe("squads from owned agents", () => {
  const all = view({ ...DONE, ...own(...everyone) }), planner = new Planner(all);

  it("uses only agents the player owns, three different ones each, led by a damage dealer", () => {
    const mine = everyone.filter((_, i) => i % 3 !== 0), v = view({ ...DONE, ...own(...mine) });
    const squads = new Planner(v).rank(["Fire"], FREE);
    expect(squads.length).toBeGreaterThan(5);
    for (const s of squads) {
      expect(new Set(ids([s])).size).toBe(3);
      expect(ids([s]).every((id) => mine.includes(id))).toBe(true);
      expect(jobOf(v.characters.get(s.picks[0]!.id)!)).toBe("damage");
    }
  });
  it("knows who sets off an Additional Ability", () => {
    const [ellen, lycaon, nicole, anby] = ["1191", "1141", "1031", "1011"].map((id) => all.characters.get(id)!);
    expect([link(ellen!.partners!, ellen!, lycaon!), link(ellen!.partners!, ellen!, nicole!), link(nicole!.partners!, nicole!, anby!)]).toEqual(["attribute", null, "faction"]);
  });
  it("adds up to a score worked out by hand", () => {
    const v = view({ ...DONE, ...own("1191", "1141", "1031") }), squad = new Planner(v).rank(["Ice"], FREE)[0]!;
    // Ellen and Lycaon set each other off, and nobody does for Nicole: half and a quarter of 40. Both hit the weakness: 25.
    // All three jobs: 10. No level or build is known, so those count as half: 12.5.
    expect(squad.picks.map((p) => p.ability)).toEqual([{ by: "1141", link: "attribute" }, { by: "1191", link: "attribute" }, "none"]);
    expect(squad.score).toBeCloseTo(30 + 25 + 10 + 7.5 + 5, 9);
    expect(new Planner(v).rank([], FREE)[0]!.score).toBeCloseTo((100 * 52.5) / 75, 9);
    expect(Object.values(FIT).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("never puts one agent in two squads, and finds the best split", () => {
    const { sides, others } = planner.plan([["Ice"], ["Ice"], ["Fire", "Ether"]], FREE);
    expect(new Set(ids(sides)).size).toBe(9);
    others.forEach((list, i) => { for (const s of list) expect(ids([s]).some((id) => ids(sides.filter((_, j) => j !== i)).includes(id))).toBe(false); });
  });
  it("leaves out who it's told to, and builds around who it's told to", () => {
    const first = planner.rank(["Ice"], FREE)[0]!.picks[0]!.id;
    expect(ids(planner.rank(["Ice"], { ...FREE, skip: new Set([first]) }))).not.toContain(first);
    const { sides } = planner.plan([["Ice"], ["Fire"]], { ...FREE, include: "1011" });
    expect(ids(sides).filter((id) => id === "1011")).toHaveLength(1);
  });
  it("says so when there's nobody left", () => {
    expect(new Planner(view({ ...DONE, ...own("1011", "1031", "1141") })).plan([[]], FREE).sides).toEqual([null]);
    expect(new Planner(view({ ...DONE, ...own("1191", "1031", "1141") })).plan([[], []], FREE).sides.filter(Boolean)).toHaveLength(1);
  });
  it("counts imported agents as owned, and knows their level and build", () => {
    const squad = new Planner(view({ ...DONE, ...pack(files.showcase as Account) })).rank([], FREE)[0]!;
    expect(squad.picks.map((p) => p.level).sort()).toEqual([40, 50, 60]);
    expect(squad.picks[0]!.build).toBeGreaterThan(80);
  });
  it("plans three squads from a full roster quickly", () => {
    const start = performance.now();
    new Planner(all).plan([["Ice"], ["Fire"], ["Ether"]], { ...FREE, include: "1011" });
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
