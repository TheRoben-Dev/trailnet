import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { finished, published, seeFor } from "../../../web/tests/data";
import { pack, type Account } from "./showcase";
import { person, Planner, type Squad, type Wishes } from "./teams";
import { isHidden, type View } from "./types";
import { makeView, ownKey } from "./view";

const files = published("games/hsr");
const DONE = finished(files.progress, ...files.progress.points.filter((p) => p.kind === "main").map((p) => p.id));
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts, revealed: new Set() });
const own = (...ids: string[]): Record<string, true> => Object.fromEntries(ids.map((id) => [ownKey(id), true as const]));
const everyone = [...view(DONE).characters.keys()];
const FREE: Wishes = { skip: new Set(), include: null, sustain: false };
const people = (v: View, squads: (Squad | null)[]): string[] => squads.flatMap((s) => s?.picks.map((p) => person(v.characters.get(p.id)!)) ?? []);
const total = (s: Squad): number => {
  const parts = Object.values(s.parts).filter((p) => p !== null);
  return 100 * parts.reduce((a, p) => a + p.points, 0) / parts.reduce((a, p) => a + p.max, 0);
};

describe("teams from owned characters", () => {
  const all = view({ ...DONE, ...own(...everyone) });
  const planner = new Planner(all);

  it("uses only characters the player owns, four different people each", () => {
    const mine = everyone.filter((_, i) => i % 3 !== 0);
    const v = view({ ...DONE, ...own(...mine) });
    const squads = new Planner(v).rank(["Fire"], FREE);
    expect(squads.length).toBeGreaterThan(2);
    for (const s of squads) {
      expect(s.picks.every((p) => mine.includes(p.id))).toBe(true);
      expect(new Set(people(v, [s])).size).toBe(4);
    }
  });
  it("counts imported characters as owned, and knows their level and build", () => {
    const v = view({ ...DONE, ...pack(files.showcase as Account) });
    const p = new Planner(v);
    expect(p.size).toBe([...v.characters.values()].filter((c) => c.shown).length);
    const acheron = p.rank([], { ...FREE, include: "1308" })[0]!.picks.find((x) => x.id === "1308")!;
    expect(acheron.level).toBe(80);
    expect(acheron.build).toBeGreaterThan(0);
  });
  it("adds up to a score worked out by hand", () => {
    // Acheron hits the weakness and nobody else does: 20 of 30. Two teammates are the source's own and one does a similar
    // job: 45 × (1 + 1 + 0.4) / 3 = 36. No level or build is known, so those count as half: 7.5 and 5.
    const squad = planner.rank(["Lightning"], FREE)[0]!;
    expect(squad.picks.map((p) => [p.id, p.reason])).toEqual([["1308", "lead"], ["1512", "source"], ["1409", "source"], ["1225", "same-job"]]);
    expect(squad.score).toBeCloseTo(36 + 20 + 7.5 + 5, 9);
    for (const s of planner.rank(["Fire"], FREE)) expect(s.score).toBeCloseTo(total(s), 9);
    // Without weaknesses the rest is stretched to 100.
    const open = planner.rank([], FREE).find((s) => s.picks[0]!.id === "1308")!;
    expect([open.parts.weakness, open.score]).toEqual([null, expect.closeTo((100 * 48.5) / 70, 9)]);
  });
  it("prefers a damage dealer who hits a weakness", () => {
    const lead = (weak: string): string => all.characters.get(planner.rank([weak], FREE)[0]!.picks[0]!.id)!.element;
    expect([lead("Lightning"), lead("Physical")]).toEqual(["Lightning", "Physical"]);
  });
  it("never puts one person in two teams, or two paths of one person in the same", () => {
    expect(person(all.characters.get("8005")!)).toBe("Trailblazer");
    expect(person(all.characters.get("1224")!)).toBe(person(all.characters.get("1001")!));
    for (const a of all.activities.filter((x) => x.stages[0]!.sides.length === 2)) {
      const { sides } = planner.plan(a.stages.at(-1)!.sides, FREE);
      expect(sides.every((s) => s !== null)).toBe(true);
      const used = people(all, sides);
      expect(new Set(used).size).toBe(8);
    }
  });
  it("keeps the alternatives free of whoever the other side uses", () => {
    const { sides, others } = planner.plan([["Fire"], ["Lightning"]], FREE);
    for (const s of others[0]!) expect(people(all, [s]).filter((x) => people(all, [sides[1]!]).includes(x))).toEqual([]);
  });
  it("follows the player's choices", () => {
    const top = planner.rank(["Fire"], FREE)[0]!.picks[0]!.id;
    expect(planner.rank(["Fire"], { ...FREE, skip: new Set([top]) }).flatMap((s) => s.picks.map((p) => p.id))).not.toContain(top);
    const include = "1303";
    expect(planner.rank(["Fire"], { ...FREE, include }).length).toBeGreaterThan(0);
    expect(planner.rank(["Fire"], { ...FREE, include }).every((s) => s.picks.some((p) => p.id === include))).toBe(true);
    expect(planner.plan([["Wind"], ["Ice"]], { ...FREE, include }).sides.some((s) => s?.picks.some((p) => p.id === include))).toBe(true);
    expect(planner.rank([], { ...FREE, sustain: true }).length).toBeGreaterThan(0);
    expect(planner.rank([], { ...FREE, sustain: true }).every((s) => s.sustain && s.picks.some((p) => p.job === "sustain"))).toBe(true);
  });
  it("leaves a side empty when there's nobody left for it", () => {
    const v = view({ ...DONE, ...own("1002", "1001", "1105", "1013") });
    const { sides } = new Planner(v).plan([["Wind"], ["Ice"]], FREE);
    expect(sides.filter((s) => s !== null).length).toBeLessThanOrEqual(1);
    expect(new Planner(view(DONE)).plan([[]], FREE).sides).toEqual([null]);
  });
  it("doesn't name someone the player hasn't met", () => {
    const facts = own(...everyone.filter((id) => ["1001", "1002", "1003", "1005", "1013", "1105"].includes(id)));
    const v = view(facts);
    const squads = new Planner(v).rank([], FREE);
    const replaced = squads.flatMap((s) => s.picks).filter((p) => p.for !== null);
    expect(replaced.some((p) => isHidden(p.for))).toBe(true);
    expect(replaced.every((p) => isHidden(p.for) || v.characters.has(p.for!))).toBe(true);
  });
});

describe("activities", () => {
  it("are only listed once they're reached", () => {
    const start = view({}), end = view(DONE);
    expect(start.activities.map((a) => a.name)).toEqual(["Echo of War: Supply Zone", "Cavern of Corrosion: Storage Zone"]);
    expect(start.hiddenActivities).toBeGreaterThan(20);
    expect(end.activities.slice(0, 3).map((a) => a.id)).toEqual(["moc", "pf", "as"]);
    expect(end.activities.every((a) => !("req" in a))).toBe(true);
  });
  it("have the weaknesses of both sides for every stage", () => {
    const moc = view(DONE).activities[0]!;
    expect(moc.stages.map((s) => s.stage)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(moc.stages.at(-1)!.sides).toEqual([["Physical", "Fire"], ["Ice", "Lightning"]]);
  });
});
