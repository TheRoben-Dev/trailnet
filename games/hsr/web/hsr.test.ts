import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { finished, published, seeFor } from "../../../web/tests/data";
import { plan } from "./farm";
import { past, remember } from "../../shared/web/history";
import { steps } from "./history";
import { calendar, timeLeft, type News, type NewsItem } from "../../shared/web/news";
import { check, idealSubs, maxRoll, pickBuild, rate, scoreSlot, scoreSpeed, wears } from "./score";
import { pack, unpack, type Account } from "./showcase";
import { have, need, nextStep, reaches, speedFor, STEPS, turns } from "./speed";
import { baseStats, show, speedOf, statSheet } from "./stats";
import { isHidden, type Cone, type Files, type SafeCharacter, type View } from "./types";
import { entities, makeView, ownKey } from "./view";

const files = published("games/hsr");
const raw = files as unknown as Files;
const account = files.showcase as Account;
const view = (facts: Facts, revealed: string[] = [], shown = { story: false, roster: false }): View =>
  makeView(files, { see: seeFor(files.progress, facts, shown), facts, revealed: new Set(revealed) });
const story = files.progress.points.filter((p) => p.kind === "main").map((p) => p.id);
const NEW: Facts = {}, MIDWAY = finished(files.progress, "m1021501"), DONE = finished(files.progress, ...story);
const imported = view({ ...DONE, ...pack(account) });
const acheron = imported.characters.get("1308")!;

describe("what a profile may see", () => {
  const secrets = (facts: Facts): string[] => {
    const see = seeFor(files.progress, facts);
    return [
      ...Object.values(raw.roster.characters).filter((c) => c.req && !see(c.req, "roster")).map((c) => c.name),
      ...Object.values(raw.roster.cones).filter((c) => c.req && !see(c.req, "roster")).map((c) => c.name),
      ...Object.values(raw.upgrades!.items).flatMap((i) => [...(i.req && !see(i.req) ? [i.name] : []), ...i.places.filter((p) => p.req && !see(p.req)).map((p) => p.name)]),
      ...Object.values(raw.roster.sets).flatMap((s) => [...(s.req && !see(s.req) ? [s.name] : []), ...s.places.filter((p) => p.req && !see(p.req)).map((p) => p.name)]),
    ];
  };
  const text = (facts: Facts): string => {
    const { characters, cones, sets, upgrades, ...rest } = view(facts);
    const see = seeFor(files.progress, facts);
    return JSON.stringify([[...characters], [...cones], [...sets], [...upgrades!.items], { ...rest, gear: null }, entities(files, facts).filter((e) => see(e.req, e.scope))]);
  };
  it.each([["new", NEW], ["midway", MIDWAY], ["finished", DONE]] as const)("a %s profile gets no hidden name", (name, facts) => {
    const hidden = secrets(facts), seen = text(facts);
    expect(hidden.length > 10).toBe(name !== "finished");
    expect(hidden.filter((n) => seen.includes(JSON.stringify(n).slice(1, -1)))).toEqual([]);
  });
  it("shows more as the story goes on", () => {
    expect(view(NEW).characters.has("1308")).toBe(false);
    expect(view(NEW).hiddenCharacters).toBeGreaterThan(view(MIDWAY).hiddenCharacters);
    expect(view(DONE).characters.has("1308")).toBe(true);
  });
  it("always shows owned and imported characters, and the gear they wear", () => {
    expect(view({ [ownKey("1308")]: true }).characters.get("1308")?.name).toBe("Acheron");
    const v = view({ ...pack(account) });
    expect(v.characters.get("1308")?.owned).toBe(false);
    expect(v.sets.has("117")).toBe(true);
    expect(v.sets.has("127")).toBe(false);
  });
  it("adds a hidden character only by its full name", () => {
    const v = view(NEW);
    expect([v.byFullName("acher"), v.byFullName(" ACHERON ")]).toEqual([null, "1308"]);
  });
  it("puts teams the player can build first, and knows enhanced teammates", () => {
    const teams = view({ ...DONE, ...Object.fromEntries(["1303", "1301", "8005", "1225"].map((id) => [ownKey(id), true])) }).characters.get("8005")!.build!.variants[0]!.teams;
    expect(teams.map((t) => t.owned)).toEqual([...teams.map((t) => t.owned)].sort((a, b) => b - a));
    expect(teams.flatMap((t) => t.members).some((m) => !isHidden(m) && m.id === "1310")).toBe(true);
  });
});

describe("imported stats", () => {
  it("unpacks what it packed", () => {
    expect(acheron.shown).toMatchObject({ level: 80, eidolon: 0, unknown: 0, enhanced: false });
    expect(acheron.shown!.relics.map((r) => r.slot)).toEqual(["head", "hands", "body", "feet", "sphere", "rope"]);
    expect(imported.characters.get("1005")!.shown!.enhanced).toBe(true);
    expect(imported.characters.get("8005")!.shown!.level).toBe(80); // The showcase has 8006, the same character.
  });
  it("survives damaged or unknown data", () => {
    expect(unpack("{", raw.gear)).toBeNull();
    expect(unpack(undefined, raw.gear)).toBeNull();
    const odd = JSON.parse(pack(account)["show/1308"] as string) as unknown[];
    (odd[6] as unknown[][])[0]![0] = "99999";
    expect(unpack(JSON.stringify(odd), raw.gear)).toMatchObject({ unknown: 1 });
  });
  it("adds up the stat sheet", () => {
    const sheet = Object.fromEntries(statSheet(acheron, acheron.shown!, imported.cones.get("23024"), imported.sets).map((l) => [l.label, show(l.value, l.percent)]));
    // ATK%: traces 28%, feet and rope 43.2% each, a body substat with 3 rolls and 3 steps. Flat ATK: hands 352.8 and a
    // sphere substat with 2 rolls. No set adds ATK, since only one piece of each planar set is worn.
    const c = raw.roster.characters["1308"]!.base![6]!.atk!, l = raw.roster.cones["23024"]!.base[6]!.atk!;
    const atk = (c[0] + c[1] * 79 + l[0] + l[1] * 79) * (1 + 0.28 + 0.432 + 0.432 + 3 * 0.03456 + 3 * 0.00432) + 352.8 + 2 * 16.935;
    expect(sheet.ATK).toBe(String(Math.floor(atk)));
    expect(sheet["CRIT DMG"]).toBe(show(0.5 + 0.24 + 0.36 + 0.648 + (3 + 4 + 2 + 2) * 0.05184 + (2 + 5 + 1 + 2) * 0.00648, true));
  });
});

describe("a real showcase", () => {
  type Flat = { _flat: { props: { value: number }[] } };
  const answer = JSON.parse(readFileSync(new URL("../server/tests/fixtures/showcase-real-480.json", import.meta.url), "utf8")) as
    { detailInfo: { avatarDetailList: { avatarId: number; equipment: Flat; relicList: Flat[] }[] } };
  const packed = pack(files.realShowcase as Account);
  const real = view({ ...DONE, ...packed }).characters.get("1308")!;
  // Boundless Choreo isn't in the saved data. These are its values at level 80 in the same answer, and 16% CRIT Rate at S5.
  const [hp, atk, def] = answer.detailInfo.avatarDetailList.find((c) => c.avatarId === 1308)!.equipment._flat.props.map((p): [number, number] => [p.value, 0]);
  const cone = { path: real.path, base: Array(7).fill({ hp, atk, def }), stats: Array(5).fill({ CriticalChanceBase: 0.16 }) } as unknown as Cone;

  it("gets the same value as Enka for every main stat and substat", () => {
    for (const c of answer.detailInfo.avatarDetailList) {
      const shown = unpack(packed[`show/${c.avatarId}`], raw.gear)!;
      expect(shown.unknown).toBe(0);
      const ours = shown.relics.map((r) => [r.main.value, ...r.subs.map((s) => s.value)]);
      const theirs = c.relicList.map((r) => r._flat.props.map((p) => p.value));
      expect(ours.map((r) => r.length)).toEqual(theirs.map((r) => r.length));
      ours.flat().forEach((value, i) => expect(value / theirs.flat()[i]!).toBeCloseTo(1, 4));
    }
  });
  it("adds up to the sheet worked out by hand", () => {
    const sheet = Object.fromEntries(statSheet(real, real.shown!, cone, imported.sets).map((l) => [l.label, show(l.value, l.percent)]));
    // ATK: (698.544 + 476.28) × (1 + 0.9806 relics + 0.28 traces + 0.12 set) + 543.319 = 3340.1
    expect(sheet).toMatchObject({ HP: "3348", ATK: "3340", DEF: "945", SPD: "133", "CRIT Rate": "60.6%", "CRIT DMG": "97.3%", "Break Effect": "27.8%" });
  });
  it("scores a relic as worked out by hand", () => {
    // SPD shoes at +15: 40. One CRIT DMG roll, and 40.22 flat ATK = 3.42% of 1174.8 = 0.79 rolls. 60 × 1.79 / 8 = 13.44.
    const feet = real.shown!.relics.find((r) => r.slot === "feet")!;
    expect(scoreSlot(imported.gear, pickBuild(real)!, baseStats(real, real.shown!, cone), "feet", feet).score).toBeCloseTo(53.44, 2);
  });
});

describe("scores", () => {
  const { gear } = imported;
  const build = pickBuild(acheron)!;
  const result = check(imported, acheron, build, acheron.shown!);
  it("matches a relic worked out by hand", () => {
    // Feet: ATK% at +15 gives 40. CRIT DMG has 2 rolls with 1 step: 2 × 5.184% + 0.648% = 11.016%, or 1.7 of the best
    // 6.48% roll. Its weight is 1, and SPD, DEF and HP% have none. The best possible feet have CRIT Rate, CRIT DMG and
    // five upgrades: 7. So 60 × 1.7 / 7 = 14.571, and the slot scores 54.571.
    const feet = result.slots[3]!;
    expect(feet.useful).toBeCloseTo(1.7, 9);
    expect(feet.ideal).toBe(7);
    expect(feet.score).toBeCloseTo(40 + (60 * 1.7) / 7, 9);
  });
  it("adds up to the total", () => {
    const relics = result.slots.reduce((a, s) => a + s.score, 0) / 6 * 0.75;
    expect(result.total).toBeCloseTo(relics + 10 + 0 + 5 + 5, 9);
    expect([result.relicSet, result.planarSet]).toEqual([true, false]);
  });
  it("counts a flat stat as the percentage it adds", () => {
    const sphere = result.slots[4]!.subs.find((s) => s.property === "AttackDelta")!;
    expect(sphere.as!.property).toBe("AttackAddedRatio");
    expect(sphere.rolls).toBeCloseTo(sphere.as!.value / maxRoll(gear, "AttackAddedRatio"), 12);
  });
  it("orders fixes by what they add", () => {
    const gains = result.fixes.map((f) => f.gain);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    expect(result.fixes[0]!.kind).toBe("planarSet");
  });
  it("never gives points for a wrong main stat, and says so first", () => {
    const relic = acheron.shown!.relics[2]!;
    const wrong = scoreSlot(gear, build, { atk: 1200 }, "body", { ...relic, main: { property: "HealRatioBase", value: 0.3 } });
    expect(wrong.main).toMatchObject({ points: 0, right: false });
  });
  it("handles missing relics", () => {
    const march = imported.characters.get("1001")!;
    const empty = check(imported, march, pickBuild(march)!, march.shown!);
    expect(empty.fixes.filter((f) => f.kind === "missing").length).toBe(6);
    expect(empty.total).toBeCloseTo(5 * 20 / 80, 9);
    expect(empty.fixes.some((f) => f.kind === "cone")).toBe(true);
  });
  it("accepts any of several valid sets, and picks the build that fits best", () => {
    const count = new Map([["114", 2], ["121", 2]]);
    expect(wears({ sets: [], alternative: false, pairs: ["114", "121"], pairStats: ["SpeedAddedRatio"] }, count, 4)).toBe(true);
    expect(wears({ sets: ["114"], alternative: false }, count, 4)).toBe(false);
    expect(wears({ sets: ["114", "121"], alternative: false }, count, 4)).toBe(true);
    expect(wears({ sets: [{ t: "hidden", key: "x" }], alternative: false }, count, 4)).toBe(false);
  });
  it("stays within 0 and 100 for every character with a recommendation", () => {
    for (const c of imported.characters.values()) {
      for (const b of [c.build, c.enhanced]) {
        if (!b) continue;
        const r = check(imported, c as SafeCharacter, b, acheron.shown!);
        expect(r.total).toBeGreaterThanOrEqual(0);
        expect(r.total).toBeLessThanOrEqual(100);
      }
    }
  });
  it("needs weights to have an ideal", () => expect(idealSubs(gear, {}, "HPDelta")).toBe(0));
});

describe("speed", () => {
  it("knows the breakpoints", () => {
    // turns × 10,000 ÷ the action value of that many cycles, which is 150, 250 or 350.
    expect(STEPS.map(speedFor)).toEqual([120, 133.334, 142.858, 160, 171.429, 200]);
    for (const s of STEPS) expect([turns(speedFor(s), s.cycles), turns(speedFor(s) - 0.1, s.cycles)]).toEqual([s.turns, s.turns - 1]);
    expect([nextStep(133.4)?.turns, nextStep(250)]).toEqual([5, null]);
  });
  it("never rounds a miss into a hit", () => {
    expect([have(133.29), need(133.334), need(120), reaches(133.3, 133.334), reaches(133.4, 133.334)]).toEqual(["133.2", "133.4", "120", false, true]);
  });
  it("gives half the points for getting closer and the rest for arriving", () => {
    expect([scoreSpeed(100, 100, 120), scoreSpeed(100, 110, 120), scoreSpeed(100, 119.9, 120), scoreSpeed(100, 120, 120), scoreSpeed(125, 125, 120)])
      .toEqual([0, 2.5, expect.closeTo(4.975, 9) as number, 10, 10]);
  });
  const { now, base } = speedOf(acheron, acheron.shown!, imported.cones.get("23024"), imported.sets)!;
  const plain = rate(imported, acheron)!;
  it("changes nothing without a target", () => {
    expect(plain.speed).toBeNull();
    expect(rate(imported, { ...acheron, speedGoal: 0 })).toEqual(plain);
  });
  it("counts a target from the player, and a miss becomes something to fix", () => {
    const aim = (speedGoal: number): ReturnType<typeof check> => rate(imported, { ...acheron, speedGoal })!;
    const hit = aim(Math.floor(now)), miss = aim(200);
    const relics = plain.slots.reduce((a, s) => a + s.score, 0) / 600;
    expect(hit.total).toBeCloseTo(plain.total - 10 * relics + 10, 9);
    expect(miss.speed!.points).toBeCloseTo((5 * (now - base)) / (200 - base), 9);
    expect(miss.fixes.find((f) => f.kind === "speed")!.gain).toBeGreaterThan(5);
    expect(hit.fixes.some((f) => f.kind === "speed")).toBe(false);
  });
  it("uses the source's target until the player picks another", () => {
    const build = { ...acheron.build!, variants: acheron.build!.variants.map((v) => ({ ...v, speed: 160 })) };
    expect(rate(imported, { ...acheron, build })!.speed!.want).toBe(160);
    expect(rate(imported, { ...acheron, build, speedGoal: 120 })!.speed!.want).toBe(120);
    expect(rate(imported, { ...acheron, build, speedGoal: 0 })!.speed).toBeNull();
    expect(view({ ...DONE, ...pack(account), "spd/1308": 142.858 }).characters.get("1308")!.speedGoal).toBe(142.858);
  });
});

describe("build history", () => {
  const at = (n: number): string => new Date(Date.UTC(2026, 11, 1) + n * 86_400_000).toISOString();
  /** Acheron's import on a day, with her feet at some level. */
  const day = (n: number, level: number): Record<string, string> => {
    const packed = JSON.parse(pack(account)["show/1308"] as string) as unknown[];
    (packed[6] as [string, number][])[3]![1] = level;
    packed[7] = at(n);
    return { "show/1308": JSON.stringify(packed) };
  };
  const play = (days: [number, number][], uid = "700000001"): Facts => days.reduce<Facts>((facts, [n, level]) => {
    const now = day(n, level);
    return Object.fromEntries(Object.entries({ ...facts, uid, ...now, ...remember(facts, now) }).filter(([, v]) => v !== null));
  }, { uid });
  const kept = (facts: Facts): string[] => past(facts, "1308", (v) => unpack(v, raw.gear)).map((s) => s.at);

  it("keeps a version once something about it changes", () => {
    expect(kept(play([[1, 0], [2, 0], [3, 15], [4, 15]]))).toEqual([at(2)]);
    expect(kept(play([[1, 0], [2, 6], [3, 15]]))).toEqual([at(1), at(2)]);
  });
  it("ignores an older answer, and anything added after the time", () => {
    const now = play([[5, 9]]);
    expect(remember(now, day(4, 3))).toEqual({});
    const more = JSON.stringify([...JSON.parse(day(6, 9)["show/1308"]!) as unknown[], "traces"]);
    expect(remember(now, { "show/1308": more })).toEqual({});
  });
  it("shows what each import changed", () => {
    const facts = { ...DONE, ...play([[1, 0], [2, 15]]) }, v = view(facts);
    const [first, second] = steps(v, v.characters.get("1308")!, facts);
    // 40 main stat points for levels 0 to 15, on one relic of six that share 75 points.
    expect(second!.gain).toBeCloseTo((40 * 0.75) / 6, 9);
    expect([first!.gain, second!.slots, second!.other]).toEqual([null, [{ slot: "feet", from: 15, to: 55 }], []]);
  });
  it("keeps the first and the newest when it's full, and thins out the middle", () => {
    const facts = play(Array.from({ length: 40 }, (_, i) => [i, i % 2 ? 15 : 3]));
    const list = kept(facts);
    expect([list.length, list[0], list.at(-1)]).toEqual([20, at(0), at(38)]);
  });
  it("doesn't mix two accounts", () => {
    const mine = play([[1, 0], [2, 6]]), now = day(3, 15);
    const theirs = { ...mine, uid: "700000009", ...now, ...remember(mine, now) };
    expect(kept(theirs)).toEqual([]);
    expect(kept({ ...theirs, uid: "700000001" })).toEqual([at(1), at(2)]);
  });
  it("survives damaged facts", () => {
    expect(remember({ "show/1308": "{" }, day(1, 1))).toEqual({});
    expect(past({ uid: "1", "past/1/1308/5": "nope" }, "1308", (v) => unpack(v, raw.gear))).toEqual([]);
  });
});

describe("farm next", () => {
  it("ranks places, gives reasons and leaves out what can't be scored", () => {
    const result = plan(imported);
    expect(result.stops.length).toBeGreaterThan(1);
    expect(result.stops.map((s) => s.gain)).toEqual(result.stops.map((s) => s.gain).sort((a, b) => b - a));
    expect(result.stops.every((s) => s.needs.length > 0 && Math.abs(s.gain - s.needs.reduce((a, n) => a + n.gain, 0)) < 1e-9)).toBe(true);
    expect(result.unscored).toContain("1301");
  });
  it("hides places the story hasn't opened", () => {
    const early = plan(view({ ...pack(account) }));
    expect(early.locked).toBeGreaterThan(0);
    expect(JSON.stringify(early.stops)).not.toContain("Reverie");
  });
  it("can leave a character out", () => {
    const names = (skip: string[]): string[] => plan(imported, new Set(skip)).stops.flatMap((s) => s.needs.map((n) => n.character));
    expect(names([])).toContain("1001");
    expect(names(["1001"])).not.toContain("1001");
  });
});

describe("banners", () => {
  it("hides names that aren't in the data until the newest story, or until revealed", () => {
    const shark = (v: View) => v.banners.find((b) => b.news === "1433" && b.kind === "cone")!;
    expect(shark(view(MIDWAY)).name).toEqual({ t: "hidden", key: `cone:${shark(view(MIDWAY)).id}` });
    expect(shark(view(MIDWAY, [`cone:${shark(view(MIDWAY)).id}`])).name).toBe("No Shifts on Rainy Days");
    expect(shark(view(DONE)).name).toBe("No Shifts on Rainy Days");
  });
  it("has light cones, and warps without an end", () => {
    const { banners } = view(DONE);
    expect(banners.find((b) => b.featured === "23063")).toMatchObject({ kind: "cone", type: "cone", to: "2027-01-13T10:59:00Z" });
    expect(banners.filter((b) => b.to === null).every((b) => b.type.startsWith("collab"))).toBe(true);
  });
});

describe("news", () => {
  const news = (facts: Facts, revealed: string[] = [], shown?: { story: boolean; roster: boolean }): News => view(facts, revealed, shown).news!;
  const notice = (n: News, id: string): NewsItem => n.items.find((i) => i.id === id)!;
  it("keeps story out of titles and text until the newest story is done", () => {
    for (const facts of [NEW, MIDWAY]) {
      const n = notice(news(facts), "1495");
      expect(n.title).toBe("A new mission");
      expect(JSON.stringify(n)).not.toMatch(/Film Reel|Finality|Planarcadia/);
      expect(JSON.stringify(n)).toContain("Trailblaze Level ≥ 21");
    }
    expect(notice(news(DONE), "1495").title).toContain("Film Reel");
    expect(notice(news(NEW, [], { story: true, roster: false }), "1495").title).toContain("Film Reel");
  });
  it("never shows two markers in a row, and reveals one part at a time", () => {
    const n = notice(news(NEW), "1498");
    const markers = n.blocks.flatMap((b) => (b.t === "hidden" ? [b.key] : []));
    expect(markers.length).toBeGreaterThan(1);
    expect(n.blocks.some((b, i) => b.t === "hidden" && n.blocks[i + 1]?.t === "hidden")).toBe(false);
    const after = notice(news(NEW, [markers[0]!]), "1498");
    expect(after.blocks.flatMap((b) => (b.t === "hidden" ? [b.key] : []))).toEqual(markers.slice(1));
    expect([n.title, after.title]).toEqual(["Update notes for version 4.8", 'Version 4.8 "Traveler from the Film Reel" Update Details']);
  });
  it("sorts the calendar by what ends or starts first", () => {
    const { running, soon } = calendar(news(DONE), Date.parse("2026-12-24T12:00:00Z"));
    expect(running[0]?.name).toBe("Version 4.8 Event Warp: Phase I");
    expect(running.at(-1)?.name).toBe("Intersecting Melodies");
    expect(soon[0]?.name).toBe("Apocalyptic Shadow: Militant Celestial");
    expect(calendar(news(DONE), Date.parse("2027-04-01T00:00:00Z")).running.map((e) => e.name)).toEqual(["Intersecting Melodies"]);
    expect(calendar(null)).toEqual({ running: [], soon: [] });
  });
  it("hides an endgame season from a new player", () => {
    expect(news(NEW).calendar.filter((e) => isHidden(e.name))).toHaveLength(3);
    expect(news(DONE).calendar.filter((e) => isHidden(e.name))).toHaveLength(0);
  });
  it("counts down", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(["2026-12-24T12:30:00Z", "2026-12-24T13:10:00Z", "2026-12-26T11:00:00Z", "2026-12-27T13:00:00Z"].map((t) => timeLeft(t, now)))
      .toEqual(["under an hour", "1 hour", "47 hours", "3 days"]);
  });
});
