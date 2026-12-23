import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { finished, published, seeFor } from "../../../web/tests/data";
import { past, remember } from "../../shared/web/history";
import { plan } from "./farm";
import { steps } from "./history";
import { idealSubs, rate } from "./score";
import { pack, unpack, type Account } from "./showcase";
import { engineStats, show, statSheet } from "./stats";
import type { Files, SafeCharacter, View } from "./types";
import { entities, makeView, ownKey } from "./view";

const files = published("games/zzz");
const raw = files as unknown as Files;
const account = files.showcase as Account;
const view = (facts: Facts, revealed: string[] = []): View => makeView(files, { see: seeFor(files.progress, facts), facts, revealed: new Set(revealed) });
const NEW: Facts = {}, MIDWAY = finished(files.progress, "q40601"), DONE = finished(files.progress, ...files.progress.points.map((p) => p.id));
const imported = view({ ...DONE, ...pack(account) });
const agent = (v: View, id: string): SafeCharacter => v.characters.get(id)!;
const ellen = agent(imported, "1191"), anby = agent(imported, "1011"), nicole = agent(imported, "1031");

describe("what a profile may see", () => {
  const secrets = (facts: Facts): string[] => {
    const see = seeFor(files.progress, facts), { characters, cones, sets } = raw.roster;
    return [
      ...[characters, cones].flatMap((t) => Object.values(t).filter((x) => x.req && !see(x.req, "roster")).map((x) => x.name)),
      ...[sets, raw.upgrades!.items].flatMap((t) => Object.values(t).filter((x) => x.req && !see(x.req)).map((x) => x.name)),
    ];
  };
  const text = (facts: Facts): string => {
    const { characters, cones, sets, upgrades, ...rest } = view(facts), see = seeFor(files.progress, facts);
    return JSON.stringify([[...characters], [...cones], [...sets], [...upgrades!.items], { ...rest, gear: null }, entities(files, facts).filter((e) => see(e.req, e.scope))]);
  };
  it.each([["new", NEW], ["midway", MIDWAY], ["finished", DONE]] as const)("a %s profile gets no hidden name", (name, facts) => {
    const hidden = secrets(facts), seen = text(facts);
    expect(hidden.length > 10).toBe(name !== "finished");
    expect(hidden.filter((n) => seen.includes(JSON.stringify(n)))).toEqual([]);
  });
  it("always shows owned and imported agents, and the gear they wear", () => {
    expect(view(NEW).characters.has("1371")).toBe(false);
    expect(view({ [ownKey("1371")]: true }).characters.get("1371")?.name).toBe("Yixuan");
    expect(view(pack(account)).sets.has("32500")).toBe(true);
  });
  it("adds a hidden agent only by their full name", () => {
    expect([view(NEW).byFullName("yixu"), view(NEW).byFullName(" YIXUAN ")]).toEqual([null, "1371"]);
  });
});

describe("imported stats", () => {
  it("unpacks what it packed, and keeps out an agent the player has hidden", () => {
    expect(Object.keys(pack(account))).toEqual(["show/1191", "show/1011", "show/1031"]);
    const s = ellen.shown!;
    expect([s.level, s.ascension, s.eidolon, s.core, s.discs.length, s.unknown]).toEqual([60, 5, 1, 6, 6, 0]);
    expect(s.discs[3]!.main).toEqual({ property: "20103", value: expect.closeTo(0.24, 9) }); // The game shows 24% CRIT Rate at +15.
    expect(s.discs[0]!.subs[0]).toEqual({ property: "20103", value: expect.closeTo(0.072, 9), rolls: 3 });
    expect([unpack("{", raw.gear), unpack(3, raw.gear)]).toEqual([null, null]);
  });
  it("gives a W-Engine the stats the game shows at level 60", () => {
    expect(engineStats(raw.roster.cones["14102"]!, { id: "14102", level: 60, ascension: 5, rank: 1 }, raw.gear)).toEqual({ "12101": 684, "20103": 2400 });
  });
  it("adds up a stat sheet", () => {
    const sheet = new Map(statSheet(ellen, ellen.shown!, imported.cones.get("14119"), imported.sets, imported.gear).map((l) => [l.label, show(l)]));
    // CRIT Rate: her own 5% and 14.4% from the Core Skill, 24% from disc 4, 12 substat rolls of 2.4%, and 8% from two Woodpecker Electro.
    // The rest is her W-Engine's.
    const engine = engineStats(imported.cones.get("14119")!, ellen.shown!.cone!, imported.gear)!["20103"] ?? 0;
    const own = (raw.roster.characters["1191"]!.stats.base["20101"]! + (raw.roster.characters["1191"]!.stats.core[6]?.["20101"] ?? 0)) / 100;
    expect(sheet.get("CRIT Rate")).toBe(`${(own + 24 + 12 * 2.4 + 8 + engine / 100).toFixed(1)}%`);
    expect(sheet.get("Ice DMG Bonus")).toBe("35.5%"); // 7.5% × 3.4 at +12, and 10% from two Polar Metal.
    expect(sheet.get("Energy Regen")).toBe("1.20");
  });
});

describe("build check", () => {
  it("adds up to a score worked out by hand", () => {
    const r = rate(imported, ellen)!;
    // Eight useful rolls are the most with three wanted substats, and seven when the main stat is one of them.
    expect([idealSubs(["a", "b", "c"], "x"), idealSubs(["a", "b", "c"], "a"), idealSubs([], "x")]).toEqual([8, 7, 0]);
    const slots = [100, 40 + 52.5, 40 + 52.5, 100, 32 + 22.5, 40 + (60 * 3) / 7];
    r.slots.forEach((s, i) => { expect(s.score, s.slot).toBeCloseTo(slots[i]!, 9); });
    expect(r.total).toBeCloseTo((slots.reduce((a, b) => a + b, 0) * 75) / 600 + 10 + 5 + 5 + 5, 9);
    expect([r.four, r.two, r.fits, r.pair]).toEqual([true, true, true, { four: "32500", two: "31000" }]);
  });
  it("puts the biggest gain first, and names what's wrong", () => {
    const r = rate(imported, anby)!;
    expect(r.fixes.map((f) => f.gain)).toEqual(r.fixes.map((f) => f.gain).sort((a, b) => b - a));
    expect(r.fixes.filter((f) => f.kind === "missing").map((f) => f.slot)).toEqual(["3", "6"]);
    expect(r.fixes.find((f) => f.kind === "main")?.slot).toBe("4");
    expect(r.fixes.filter((f) => f.kind === "upgrade").map((f) => f.slot)).toEqual(expect.arrayContaining(["2", "5"]));
    // Three Shockstar Disco complete the two-piece half of another recommended pair.
    expect([r.four, r.two, r.pair]).toEqual([false, true, { four: "33200", two: "31200" }]);
  });
  it("doesn't count a W-Engine of another specialty", () => {
    const r = rate(imported, nicole)!;
    expect([r.fits, r.cone]).toEqual([false, 0]);
    expect(r.total).toBeCloseTo((5 * 40) / 60, 9);
  });
  it("has stats to check for every recommended build", () => {
    for (const c of view(DONE).characters.values()) if (c.build) {
      expect(c.build.subs.length, c.name).toBeGreaterThan(0);
      expect(["4", "5", "6"].every((s) => (c.build!.mains[s as "4"] ?? []).length > 0), c.name).toBe(true);
    }
  });
});

describe("farming", () => {
  it("sends the player where a missing set drops", () => {
    const p = plan(imported);
    expect(p.stops.length).toBeGreaterThan(0);
    for (const s of p.stops) for (const n of s.needs) expect(s.stage.sets).toContain(n.set);
    expect(p.stops.map((s) => s.gain)).toEqual(p.stops.map((s) => s.gain).sort((a, b) => b - a));
    expect(plan(imported, new Set(["1191", "1011", "1031"]))).toEqual({ stops: [], upgrades: [], unscored: [], elsewhere: [] });
  });
  it("only suggests levels for discs with a good main stat", () => {
    expect(plan(imported).upgrades.map((u) => [u.character, u.slots])).toEqual(expect.arrayContaining([["1191", ["5"]], ["1011", expect.arrayContaining(["2", "5"])]]));
  });
});

describe("build history", () => {
  it("shows what a later import changed", () => {
    const later: Account = { ...account, fetchedAt: "2026-12-23T12:00:00Z", characters: account.characters.map((c) => (c.id !== "1191" ? c : { ...c, discs: c.discs.map((d) => (d.slot === 5 ? { ...d, level: 15 } : d)) })) };
    const before = pack(account), facts: Facts = { ...DONE, ...before, ...remember({ ...DONE, ...before }, pack(later)), ...pack(later) };
    expect(past(facts, "1191", (v) => unpack(v, raw.gear)).length).toBeGreaterThan(0);
    const last = steps(view(facts), agent(view(facts), "1191"), facts).at(-1)!;
    expect(last.gain).toBeCloseTo((8 * 75) / 600, 9);
  });
});
